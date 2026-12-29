import {
  DRIVER_AVAILABILITY_STATUSES,
  GLOBAL_ROLES,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  PLAN_CODES,
  SUBSCRIPTION_STATUSES,
  TENANT_ROLES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
} from '@dispatchos/shared';
import { Types } from 'mongoose';
import { connectMongo, disconnectMongo } from '../core/config/database.js';
import { getEnv } from '../core/config/env.js';
import {
  DeliveryZoneModel,
  DriverModel,
  HubModel,
  MembershipModel,
  OrganizationModel,
  SubscriptionModel,
  UserModel,
  VehicleModel,
} from '../core/db/models.js';
import { hashPassword } from '../core/utils/crypto.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] ?? 'DispatchDemo123!';

async function upsertUser(input: {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  globalRole: 'USER' | 'SUPER_ADMIN';
  passwordHash: string;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await UserModel.findOne({ normalizedEmail }).exec();
  if (existing) return existing;
  return UserModel.create({
    ...input,
    email: normalizedEmail,
    normalizedEmail,
    isEmailVerified: true,
    isActive: true,
  });
}

async function upsertOrganization(input: {
  name: string;
  slug: string;
  organizationType: 'LOGISTICS' | 'PHARMACY';
  ownerId: Types.ObjectId;
  contactEmail: string;
}) {
  const existing = await OrganizationModel.findOne({ slug: input.slug }).exec();
  if (existing) return existing;
  const org = await OrganizationModel.create({
    name: input.name,
    slug: input.slug,
    organizationType: input.organizationType,
    status: ORGANIZATION_STATUSES.ACTIVE,
    ownerId: input.ownerId,
    contactEmail: input.contactEmail,
    phoneNumber: '+91 8000000001',
    address: 'Demo HQ',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    settings: {
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      operatingHours: { open: '08:00', close: '22:00' },
      requirePhotoPod: false,
      requireOtpPod: true,
    },
  });
  const now = new Date();
  await SubscriptionModel.updateOne(
    { organizationId: org._id },
    {
      $setOnInsert: {
        organizationId: org._id,
        planCode: PLAN_CODES.FREE,
        billingCycle: 'MONTHLY',
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        usageThisPeriod: { deliveriesCount: 0 },
        cancelAtPeriodEnd: false,
      },
    },
    { upsert: true }
  ).exec();
  return org;
}

async function upsertMembership(input: {
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role:
    | 'BUSINESS_OWNER'
    | 'BUSINESS_ADMIN'
    | 'HUB_MANAGER'
    | 'DISPATCHER'
    | 'DELIVERY_PARTNER'
    | 'CUSTOMER';
  hubIds?: Types.ObjectId[];
}) {
  const existing = await MembershipModel.findOne({
    organizationId: input.organizationId,
    userId: input.userId,
  }).exec();
  if (existing) return existing;
  return MembershipModel.create({
    organizationId: input.organizationId,
    userId: input.userId,
    role: input.role,
    status: MEMBERSHIP_STATUSES.ACTIVE,
    hubIds: input.hubIds ?? [],
    invitedBy: input.userId,
    inviteEmail: null,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    joinedAt: new Date(),
  });
}

async function upsertHub(input: {
  organizationId: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  lng: number;
  lat: number;
  serviceRadiusKm: number;
}) {
  const existing = await HubModel.findOne({
    organizationId: input.organizationId,
    code: input.code,
  }).exec();
  if (existing) return existing;
  return HubModel.create({
    organizationId: input.organizationId,
    name: input.name,
    code: input.code,
    address: input.address,
    location: { type: 'Point', coordinates: [input.lng, input.lat] },
    serviceRadiusKm: input.serviceRadiusKm,
    isActive: true,
  });
}

async function upsertZone(input: {
  organizationId: Types.ObjectId;
  hubId: Types.ObjectId;
  name: string;
  ring: [number, number][];
  baseFeeMinor: number;
  perKmFeeMinor: number;
  slaMinutes: number;
}) {
  const existing = await DeliveryZoneModel.findOne({
    organizationId: input.organizationId,
    name: input.name,
  }).exec();
  if (existing) return existing;
  return DeliveryZoneModel.create({
    organizationId: input.organizationId,
    hubId: input.hubId,
    name: input.name,
    geometry: { type: 'Polygon', coordinates: [input.ring] },
    baseFeeMinor: input.baseFeeMinor,
    perKmFeeMinor: input.perKmFeeMinor,
    slaMinutes: input.slaMinutes,
    isActive: true,
  });
}

async function upsertVehicle(input: {
  organizationId: Types.ObjectId;
  plateNumber: string;
  type: 'BIKE' | 'SCOOTER' | 'CAR' | 'VAN';
  maxWeightKg: number;
  maxVolumeLiters: number;
}) {
  const existing = await VehicleModel.findOne({
    organizationId: input.organizationId,
    plateNumber: input.plateNumber,
  }).exec();
  if (existing) return existing;
  return VehicleModel.create({
    organizationId: input.organizationId,
    plateNumber: input.plateNumber,
    type: input.type,
    maxWeightKg: input.maxWeightKg,
    maxVolumeLiters: input.maxVolumeLiters,
    status: VEHICLE_STATUSES.ACTIVE,
  });
}

async function upsertDriver(input: {
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  hubId: Types.ObjectId;
  vehicleId: Types.ObjectId;
  lng: number;
  lat: number;
  availabilityStatus: 'OFFLINE' | 'AVAILABLE' | 'ON_BREAK';
  isVerified: boolean;
  reliabilityScore: number;
  totalDeliveries: number;
}) {
  const existing = await DriverModel.findOne({
    organizationId: input.organizationId,
    userId: input.userId,
  }).exec();
  if (existing) return existing;
  return DriverModel.create({
    organizationId: input.organizationId,
    userId: input.userId,
    hubId: input.hubId,
    vehicleId: input.vehicleId,
    isVerified: input.isVerified,
    availabilityStatus: input.availabilityStatus,
    currentLocation: { type: 'Point', coordinates: [input.lng, input.lat] },
    lastLocationAt: new Date(),
    activeDeliveryCount: 0,
    pendingOfferCount: 0,
    maxConcurrentDeliveries: 2,
    reliabilityScore: input.reliabilityScore,
    totalDeliveries: input.totalDeliveries,
  });
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.MONGODB_URI) {
    console.error(
      'MONGODB_URI is empty in .env. Set your MongoDB Atlas M0 or local rs0 URI first.'
    );
    process.exit(1);
  }

  await connectMongo(env.MONGODB_URI);
  console.log('Connected to MongoDB. Seeding DispatchOS Phase 3 demo data...');

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // Platform Super Admin
  await upsertUser({
    firstName: 'Platform',
    lastName: 'Admin',
    email: 'admin@dispatchos.local',
    phoneNumber: '+91 9000000000',
    globalRole: GLOBAL_ROLES.SUPER_ADMIN,
    passwordHash,
  });

  // Tenant 1: MetroRush Logistics (Bengaluru)
  const metroOwner = await upsertUser({
    firstName: 'Aarav',
    lastName: 'Mehta',
    email: 'owner@metrorush.local',
    phoneNumber: '+91 9876500001',
    globalRole: GLOBAL_ROLES.USER,
    passwordHash,
  });
  const metroOrg = await upsertOrganization({
    name: 'MetroRush Logistics',
    slug: 'metrorush',
    organizationType: ORGANIZATION_TYPES.LOGISTICS,
    ownerId: metroOwner._id,
    contactEmail: 'ops@metrorush.local',
  });
  await upsertMembership({
    organizationId: metroOrg._id,
    userId: metroOwner._id,
    role: TENANT_ROLES.BUSINESS_OWNER,
  });

  const indHub = await upsertHub({
    organizationId: metroOrg._id,
    name: 'Indiranagar Central Hub',
    code: 'BLR-IND-01',
    address: '100 Feet Road, Indiranagar, Bengaluru',
    lng: 77.6408,
    lat: 12.9784,
    serviceRadiusKm: 8,
  });
  const korHub = await upsertHub({
    organizationId: metroOrg._id,
    name: 'Koramangala South Hub',
    code: 'BLR-KOR-02',
    address: '80 Feet Road, Koramangala, Bengaluru',
    lng: 77.6245,
    lat: 12.9352,
    serviceRadiusKm: 10,
  });

  const hubMgr = await upsertUser({
    firstName: 'Priya',
    lastName: 'Nair',
    email: 'manager@metrorush.local',
    phoneNumber: '+91 9876500002',
    globalRole: GLOBAL_ROLES.USER,
    passwordHash,
  });
  await upsertMembership({
    organizationId: metroOrg._id,
    userId: hubMgr._id,
    role: TENANT_ROLES.HUB_MANAGER,
    hubIds: [indHub._id],
  });

  await upsertZone({
    organizationId: metroOrg._id,
    hubId: indHub._id,
    name: 'Indiranagar Core',
    ring: [
      [77.62, 12.96],
      [77.66, 12.96],
      [77.66, 12.995],
      [77.62, 12.995],
      [77.62, 12.96],
    ],
    baseFeeMinor: 4000,
    perKmFeeMinor: 1200,
    slaMinutes: 40,
  });
  await upsertZone({
    organizationId: metroOrg._id,
    hubId: korHub._id,
    name: 'Koramangala Express',
    ring: [
      [77.605, 12.915],
      [77.645, 12.915],
      [77.645, 12.952],
      [77.605, 12.952],
      [77.605, 12.915],
    ],
    baseFeeMinor: 3500,
    perKmFeeMinor: 1000,
    slaMinutes: 45,
  });
  await upsertZone({
    organizationId: metroOrg._id,
    hubId: indHub._id,
    name: 'CBD Priority Ring',
    ring: [
      [77.58, 12.96],
      [77.618, 12.96],
      [77.618, 12.99],
      [77.58, 12.99],
      [77.58, 12.96],
    ],
    baseFeeMinor: 5000,
    perKmFeeMinor: 1500,
    slaMinutes: 35,
  });

  const v1 = await upsertVehicle({
    organizationId: metroOrg._id,
    plateNumber: 'KA-01-EV-1001',
    type: VEHICLE_TYPES.SCOOTER,
    maxWeightKg: 25,
    maxVolumeLiters: 60,
  });
  const v2 = await upsertVehicle({
    organizationId: metroOrg._id,
    plateNumber: 'KA-01-MR-2002',
    type: VEHICLE_TYPES.BIKE,
    maxWeightKg: 20,
    maxVolumeLiters: 45,
  });
  const v3 = await upsertVehicle({
    organizationId: metroOrg._id,
    plateNumber: 'KA-01-MR-3003',
    type: VEHICLE_TYPES.VAN,
    maxWeightKg: 450,
    maxVolumeLiters: 1800,
  });

  const metroDrivers = [
    {
      firstName: 'Rohan',
      lastName: 'Kulkarni',
      email: 'driver1@metrorush.local',
      phoneNumber: '+91 9876500101',
      hub: indHub,
      vehicle: v1,
      lng: 77.6415,
      lat: 12.976,
      availabilityStatus: DRIVER_AVAILABILITY_STATUSES.AVAILABLE,
      reliabilityScore: 0.96,
      totalDeliveries: 142,
    },
    {
      firstName: 'Sana',
      lastName: 'Patel',
      email: 'driver2@metrorush.local',
      phoneNumber: '+91 9876500102',
      hub: indHub,
      vehicle: v2,
      lng: 77.632,
      lat: 12.972,
      availabilityStatus: DRIVER_AVAILABILITY_STATUSES.AVAILABLE,
      reliabilityScore: 0.93,
      totalDeliveries: 88,
    },
    {
      firstName: 'Vikram',
      lastName: 'Rao',
      email: 'driver3@metrorush.local',
      phoneNumber: '+91 9876500103',
      hub: korHub,
      vehicle: v3,
      lng: 77.6245,
      lat: 12.9352,
      availabilityStatus: DRIVER_AVAILABILITY_STATUSES.ON_BREAK,
      reliabilityScore: 0.89,
      totalDeliveries: 64,
    },
  ];

  for (const d of metroDrivers) {
    const user = await upsertUser({
      firstName: d.firstName,
      lastName: d.lastName,
      email: d.email,
      phoneNumber: d.phoneNumber,
      globalRole: GLOBAL_ROLES.USER,
      passwordHash,
    });
    await upsertMembership({
      organizationId: metroOrg._id,
      userId: user._id,
      role: TENANT_ROLES.DELIVERY_PARTNER,
      hubIds: [d.hub._id],
    });
    await upsertDriver({
      organizationId: metroOrg._id,
      userId: user._id,
      hubId: d.hub._id,
      vehicleId: d.vehicle._id,
      lng: d.lng,
      lat: d.lat,
      availabilityStatus: d.availabilityStatus,
      isVerified: true,
      reliabilityScore: d.reliabilityScore,
      totalDeliveries: d.totalDeliveries,
    });
  }

  // Tenant 2: QuickMed Express (Mumbai) — verifies multi-tenant isolation
  const quickOwner = await upsertUser({
    firstName: 'Kavya',
    lastName: 'Desai',
    email: 'owner@quickmed.local',
    phoneNumber: '+91 9820000001',
    globalRole: GLOBAL_ROLES.USER,
    passwordHash,
  });
  const quickOrg = await upsertOrganization({
    name: 'QuickMed Express',
    slug: 'quickmed',
    organizationType: ORGANIZATION_TYPES.PHARMACY,
    ownerId: quickOwner._id,
    contactEmail: 'ops@quickmed.local',
  });
  await upsertMembership({
    organizationId: quickOrg._id,
    userId: quickOwner._id,
    role: TENANT_ROLES.BUSINESS_OWNER,
  });
  const mumHub = await upsertHub({
    organizationId: quickOrg._id,
    name: 'Andheri West Depot',
    code: 'MUM-AND-01',
    address: 'Link Road, Andheri West, Mumbai',
    lng: 72.8362,
    lat: 19.1364,
    serviceRadiusKm: 9,
  });
  await upsertZone({
    organizationId: quickOrg._id,
    hubId: mumHub._id,
    name: 'Andheri Pharma Zone',
    ring: [
      [72.81, 19.11],
      [72.86, 19.11],
      [72.86, 19.16],
      [72.81, 19.16],
      [72.81, 19.11],
    ],
    baseFeeMinor: 6000,
    perKmFeeMinor: 1400,
    slaMinutes: 30,
  });
  const mv1 = await upsertVehicle({
    organizationId: quickOrg._id,
    plateNumber: 'MH-02-QM-101',
    type: VEHICLE_TYPES.SCOOTER,
    maxWeightKg: 15,
    maxVolumeLiters: 40,
  });
  const mv2 = await upsertVehicle({
    organizationId: quickOrg._id,
    plateNumber: 'MH-02-QM-202',
    type: VEHICLE_TYPES.CAR,
    maxWeightKg: 120,
    maxVolumeLiters: 380,
  });

  for (const [idx, info] of [
    { firstName: 'Arjun', lastName: 'Shah', email: 'driver1@quickmed.local', vehicle: mv1 },
    { firstName: 'Neha', lastName: 'Verma', email: 'driver2@quickmed.local', vehicle: mv2 },
  ].entries()) {
    const user = await upsertUser({
      firstName: info.firstName,
      lastName: info.lastName,
      email: info.email,
      phoneNumber: `+91 982000010${idx + 1}`,
      globalRole: GLOBAL_ROLES.USER,
      passwordHash,
    });
    await upsertMembership({
      organizationId: quickOrg._id,
      userId: user._id,
      role: TENANT_ROLES.DELIVERY_PARTNER,
      hubIds: [mumHub._id],
    });
    await upsertDriver({
      organizationId: quickOrg._id,
      userId: user._id,
      hubId: mumHub._id,
      vehicleId: info.vehicle._id,
      lng: 72.8362,
      lat: 19.1364,
      availabilityStatus:
        idx === 0
          ? DRIVER_AVAILABILITY_STATUSES.AVAILABLE
          : DRIVER_AVAILABILITY_STATUSES.OFFLINE,
      isVerified: true,
      reliabilityScore: 0.95,
      totalDeliveries: 45 + idx * 12,
    });
  }

  console.log('\nSeed complete! Demo accounts (password:', DEMO_PASSWORD, '):');
  console.log('  SUPER_ADMIN:      admin@dispatchos.local');
  console.log('  MetroRush OWNER:  owner@metrorush.local');
  console.log('  MetroRush HUBMGR: manager@metrorush.local (Indiranagar only)');
  console.log('  MetroRush DRIVER: driver1@metrorush.local .. driver3@metrorush.local');
  console.log('  QuickMed OWNER:   owner@quickmed.local');
  console.log('  QuickMed DRIVER:  driver1@quickmed.local .. driver2@quickmed.local');

  await disconnectMongo();
}

main().catch(async (err) => {
  console.error('Seed failed:', err);
  await disconnectMongo().catch(() => undefined);
  process.exit(1);
});
