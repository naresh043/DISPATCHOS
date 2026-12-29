import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { InMemoryCacheStore, InProcessLock } from '../src/core/adapters/infra/index.js';
import {
  buildInterpolatedPolyline,
  computeHaversineEstimate,
  type RoutingAdapter,
} from '../src/core/adapters/routing/routingAdapter.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import type { TrackingService } from '../src/modules/tracking/tracking.service.js';
import {
  NoopRealtimeEmitter,
  SocketGateway,
  type RealtimeEmitter,
} from '../src/core/realtime/socketGateway.js';
import {
  TestEmailService,
  createTestRepositories,
} from './helpers/testRepositories.js';

function createTestEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'http://localhost:5173',
    REDIS_ENABLED: 'false',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_distinct_at_least_32_chars',
    OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
    PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
    AUTH_RATE_LIMIT_MAX: '500',
  });
}

const deterministicRouting: RoutingAdapter = {
  async getRoute(pickup, dropoff) {
    return computeHaversineEstimate(pickup, dropoff);
  },
  async getRoutePolyline(pickup, dropoff) {
    return buildInterpolatedPolyline(pickup, dropoff);
  },
};

class TestRealtimeBus implements RealtimeEmitter {
  private target: RealtimeEmitter = new NoopRealtimeEmitter();
  attach(t: RealtimeEmitter) {
    this.target = t;
  }
  emitDeliveryCreated(p: Parameters<RealtimeEmitter['emitDeliveryCreated']>[0]) {
    this.target.emitDeliveryCreated(p);
  }
  emitDeliveryStatusUpdated(
    p: Parameters<RealtimeEmitter['emitDeliveryStatusUpdated']>[0]
  ) {
    this.target.emitDeliveryStatusUpdated(p);
  }
  emitDispatchOffer(p: Parameters<RealtimeEmitter['emitDispatchOffer']>[0]) {
    this.target.emitDispatchOffer(p);
  }
  emitDispatchResolved(p: Parameters<RealtimeEmitter['emitDispatchResolved']>[0]) {
    this.target.emitDispatchResolved(p);
  }
  emitDriverLocationUpdated(
    p: Parameters<RealtimeEmitter['emitDriverLocationUpdated']>[0]
  ) {
    this.target.emitDriverLocationUpdated(p);
  }
}

function waitForConnect(socket: ClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 4000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitForEvent<T>(socket: ClientSocket, eventName: string, ms = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${eventName}`)), ms);
    socket.once(eventName, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe('Phase 6 — Live GPS Tracking, Validation, Throttling & Socket.IO Authorization', () => {
  it('validates GPS pings, throttles locationHistory, enforces room authorization, and streams sanitized live updates', async () => {
    const env = createTestEnv();
    const logger = createLogger(env);
    const { repos, stores } = createTestRepositories();
    const bus = new TestRealtimeBus();
    let trackingService: TrackingService | null = null;

    const app = createApp({
      env,
      logger,
      repos,
      emailService: new TestEmailService(),
      cacheStore: new InMemoryCacheStore(),
      distributedLock: new InProcessLock(),
      routingAdapter: deterministicRouting,
      realtime: bus,
      onServicesReady: (services) => {
        trackingService = services.trackingService;
      },
    });

    const httpServer = createServer(app);
    const gateway = new SocketGateway({ httpServer, env, repos, logger });
    gateway.setTrackingHandler(trackingService!);
    bus.attach(gateway);

    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const socketsToClose: ClientSocket[] = [];
    const openSocket = (auth: Record<string, unknown>) => {
      const s = createSocketClient(baseUrl, {
        auth,
        transports: ['websocket'],
        reconnection: false,
      });
      socketsToClose.push(s);
      return s;
    };

    try {
      // Seed Org 1 Owner + Hub + Vehicle + Driver + Delivery
      const owner1 = await request(app).post('/api/v1/auth/register').send({
        firstName: 'Owner1',
        email: 'owner1@gps.local',
        phone: '+91 9876500001',
        password: 'StrongPassword123!',
        accountType: 'BUSINESS_OWNER',
        organizationName: 'Fleet One',
        organizationSlug: 'fleet-one',
      });
      const owner1Token = owner1.body.data.accessToken as string;
      const org1Id = owner1.body.data.session.activeOrganizationId as string;

      const hub1 = (
        await request(app)
          .post('/api/v1/hubs')
          .set('Authorization', `Bearer ${owner1Token}`)
          .send({
            name: 'Indiranagar Hub',
            code: 'IND-1',
            address: '100 Feet Road',
            location: { type: 'Point', coordinates: [77.6408, 12.9784] },
            serviceRadiusKm: 10,
          })
          .expect(201)
      ).body.data;

      const veh1 = (
        await request(app)
          .post('/api/v1/vehicles')
          .set('Authorization', `Bearer ${owner1Token}`)
          .send({
            plateNumber: 'KA-01-GPS-1',
            type: 'SCOOTER',
            maxWeightKg: 15,
            maxVolumeLiters: 40,
          })
          .expect(201)
      ).body.data;

      const onboard = await request(app)
        .post('/api/v1/drivers/onboard')
        .set('Authorization', `Bearer ${owner1Token}`)
        .send({
          firstName: 'Rohan',
          email: 'rohan@gps.local',
          phone: '+91 9876500022',
          password: 'DriverPassword123!',
          hubId: hub1.id,
          vehicleId: veh1.id,
          isVerified: true,
        })
        .expect(201);
      const driver1Id = onboard.body.data.driver.id as string;

      const driver1Token = (
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email: 'rohan@gps.local', password: 'DriverPassword123!' })
          .expect(200)
      ).body.data.accessToken as string;

      await request(app)
        .patch('/api/v1/drivers/me/availability')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({ availabilityStatus: 'AVAILABLE' })
        .expect(200);

      // Delivery + manual assign to driver 1
      const del1 = (
        await request(app)
          .post('/api/v1/deliveries')
          .set('Authorization', `Bearer ${owner1Token}`)
          .send({
            hubId: hub1.id,
            pickup: {
              address: 'Indiranagar',
              contactName: 'Store',
              contactPhone: '+91 9876543210',
              location: { type: 'Point', coordinates: [77.6408, 12.9784] },
            },
            dropoff: {
              address: 'Koramangala',
              contactName: 'Buyer',
              contactPhone: '+91 9876543211',
              location: { type: 'Point', coordinates: [77.6245, 12.9352] },
            },
            package: { description: 'Food Order', weightKg: 1.0, priority: 'EXPRESS' },
            paymentMethod: 'PREPAID',
          })
          .expect(201)
      ).body.data;

      await request(app)
        .post('/api/v1/dispatch/assign')
        .set('Authorization', `Bearer ${owner1Token}`)
        .send({ deliveryId: del1.id, driverId: driver1Id })
        .expect(200);

      // Org 2 (unauthorized tenant) + Customer (for role checks)
      const owner2 = await request(app).post('/api/v1/auth/register').send({
        firstName: 'Owner2',
        email: 'owner2@gps.local',
        phone: '+91 9876500099',
        password: 'StrongPassword123!',
        accountType: 'BUSINESS_OWNER',
        organizationName: 'Fleet Two',
        organizationSlug: 'fleet-two',
      });
      const owner2Token = owner2.body.data.accessToken as string;
      const org2Id = owner2.body.data.session.activeOrganizationId as string;

      const custToken = (
        await request(app).post('/api/v1/auth/register').send({
          firstName: 'Buyer',
          email: 'buyer@gps.local',
          phone: '+91 9876500888',
          password: 'CustomerPassword123!',
          accountType: 'CUSTOMER',
        })
      ).body.data.accessToken as string;

      // 1. HTTP GPS validation: stale (> 2 min) rejected
      await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({
          deliveryId: del1.id,
          lat: 12.9784,
          lng: 77.6408,
          heading: 180,
          speedKmh: 28,
          timestamp: new Date(Date.now() - 3 * 60_000).toISOString(),
        })
        .expect(400);

      // 2. Valid initial ping -> 200 & persisted to locationHistory (#1)
      const t0 = Date.now() - 20_000;
      await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({
          deliveryId: del1.id,
          lat: 12.9784,
          lng: 77.6408,
          heading: 180,
          speedKmh: 30,
          timestamp: new Date(t0).toISOString(),
        })
        .expect(200);
      expect(stores.locationHistory).toHaveLength(1);

      // 3. Throttling: tiny 3m drift 2s later does NOT append a new DB row
      await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({
          deliveryId: del1.id,
          lat: 12.97842,
          lng: 77.64082,
          heading: 180,
          speedKmh: 28,
          timestamp: new Date(t0 + 2_000).toISOString(),
        })
        .expect(200);
      expect(stores.locationHistory).toHaveLength(1);

      // 4. Teleportation (> 180 km/h) rejected!
      await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({
          deliveryId: del1.id,
          lat: 13.5, // ~58 km jump in 2 seconds!
          lng: 77.9,
          heading: 45,
          speedKmh: 60,
          timestamp: new Date(t0 + 4_000).toISOString(),
        })
        .expect(400);

      // 5. Realistic movement (~120m) persists second DB row (#2)
      await request(app)
        .post('/api/v1/tracking/location')
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({
          deliveryId: del1.id,
          lat: 12.9773,
          lng: 77.6405,
          heading: 195,
          speedKmh: 32,
          timestamp: new Date(t0 + 17_000).toISOString(),
        })
        .expect(200);
      expect(stores.locationHistory).toHaveLength(2);

      // 6. Public route endpoint is strictly zero-PII
      const pubRoute = await request(app)
        .get(`/api/v1/track/${del1.trackingToken}/route`)
        .expect(200);
      expect(pubRoute.body.data.routePolyline.length).toBeGreaterThanOrEqual(2);
      expect(pubRoute.body.data.trail).toHaveLength(2);
      expect(pubRoute.body.data.latestLocation.driverId).toBeUndefined();
      expect(pubRoute.body.data.latestLocation.deliveryId).toBeUndefined();

      // 7. Cross-tenant GET /tracking/deliveries/:id rejected
      await request(app)
        .get(`/api/v1/tracking/deliveries/${del1.id}`)
        .set('Authorization', `Bearer ${owner2Token}`)
        .expect(404);

      // 8. Live Socket.IO security checks
      // 8a. Reject missing auth token
      await expect(waitForConnect(openSocket({}))).rejects.toBeTruthy();

      // 8b. Reject invalid trackingToken
      await expect(
        waitForConnect(openSocket({ trackingToken: 'nonexistent-tok' }))
      ).rejects.toBeTruthy();

      // 8c. Connect valid sockets
      const owner1Socket = openSocket({ token: owner1Token, organizationId: org1Id });
      const owner2Socket = openSocket({ token: owner2Token, organizationId: org2Id });
      const driverSocket = openSocket({ token: driver1Token, organizationId: org1Id });
      const custSocket = openSocket({ token: custToken });
      const publicSocket = openSocket({ trackingToken: del1.trackingToken });

      await Promise.all([
        waitForConnect(owner1Socket),
        waitForConnect(owner2Socket),
        waitForConnect(driverSocket),
        waitForConnect(custSocket),
        waitForConnect(publicSocket),
      ]);

      // Unauthorized room joins are denied
      const pubJoinAck = await new Promise<{ ok: boolean }>((resolve) => {
        publicSocket.emit('room:subscribe:delivery', { deliveryId: del1.id }, resolve);
      });
      expect(pubJoinAck.ok).toBe(false);

      const org2JoinAck = await new Promise<{ ok: boolean }>((resolve) => {
        owner2Socket.emit('room:subscribe:delivery', { deliveryId: del1.id }, resolve);
      });
      expect(org2JoinAck.ok).toBe(false);

      // Customer CANNOT emit driver:ping
      const custPingAck = await new Promise<{ ok: boolean }>((resolve) => {
        custSocket.emit(
          'driver:ping',
          {
            lat: 12.976,
            lng: 77.64,
            heading: 180,
            speedKmh: 25,
            timestamp: new Date().toISOString(),
          },
          resolve
        );
      });
      expect(custPingAck.ok).toBe(false);

      // Track whether Org 2 accidentally receives any Org 1 broadcast
      let org2Leaked = false;
      owner2Socket.on('driver:location-updated', () => {
        org2Leaked = true;
      });

      const owner1LocPromise = waitForEvent<Record<string, unknown>>(
        owner1Socket,
        'driver:location-updated'
      );
      const publicLocPromise = waitForEvent<Record<string, unknown>>(
        publicSocket,
        'driver:location-updated'
      );

      // Authenticated driver sends live ping over Socket.IO
      const pingAck = await new Promise<{ ok: boolean }>((resolve) => {
        driverSocket.emit(
          'driver:ping',
          {
            deliveryId: del1.id,
            lat: 12.9765,
            lng: 77.64,
            heading: 190,
            speedKmh: 34,
            timestamp: new Date().toISOString(),
          },
          resolve
        );
      });
      expect(pingAck.ok).toBe(true);

      const [internalEvent, publicEvent] = await Promise.all([
        owner1LocPromise,
        publicLocPromise,
      ]);

      // Dispatcher receives full fleet payload
      expect(internalEvent['driverId']).toBe(driver1Id);
      expect(internalEvent['speedKmh']).toBe(34);
      expect(typeof internalEvent['etaMinutes']).toBe('number');

      // Public tracking subscriber receives STRICTLY SANITIZED zero-PII payload
      expect(publicEvent['lat']).toBeCloseTo(12.9765, 4);
      expect(publicEvent['driverId']).toBeUndefined();
      expect(publicEvent['deliveryId']).toBeUndefined();
      expect(publicEvent['otp']).toBeUndefined();

      await new Promise((r) => setTimeout(r, 100));
      expect(org2Leaked).toBe(false);
    } finally {
      for (const s of socketsToClose) s.disconnect();
      await gateway.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });
});
