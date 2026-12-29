import type {
  ApiResponse,
  DriverLiveLocationDto,
  LocationPingInput,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

export interface DeliveryTrackingDetailDto {
  deliveryId: string;
  deliveryStatus: string;
  pickup: { address: string; coordinates: [number, number] };
  dropoff: { address: string; coordinates: [number, number] };
  routePolyline: [number, number][]; // [lng, lat][]
  routeSource: 'osrm' | 'interpolated-fallback';
  latestLocation: DriverLiveLocationDto | null;
  etaMinutes: number;
  trail: Array<{
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    recordedAt: string;
  }>;
}

export interface PublicTrackingRouteDto {
  routePolyline: [number, number][]; // [lng, lat][]
  routeSource: 'osrm' | 'interpolated-fallback';
  latestLocation: {
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    etaMinutes: number | null;
    updatedAt: string;
  } | null;
  trail: Array<{ lat: number; lng: number }>;
}

export const trackingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    postLocationPing: builder.mutation<DriverLiveLocationDto, LocationPingInput>({
      query: (body) => ({
        url: '/tracking/location',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DriverLiveLocationDto>) =>
        unwrapApiResponse(res),
    }),

    getDeliveryTracking: builder.query<DeliveryTrackingDetailDto, string>({
      query: (deliveryId) =>
        `/tracking/deliveries/${encodeURIComponent(deliveryId)}`,
      transformResponse: (res: ApiResponse<DeliveryTrackingDetailDto>) =>
        unwrapApiResponse(res),
    }),

    getPublicTrackingRoute: builder.query<PublicTrackingRouteDto, string>({
      query: (trackingToken) =>
        `/track/${encodeURIComponent(trackingToken)}/route`,
      transformResponse: (res: ApiResponse<PublicTrackingRouteDto>) =>
        unwrapApiResponse(res),
    }),
  }),
});

export const {
  usePostLocationPingMutation,
  useGetDeliveryTrackingQuery,
  useGetPublicTrackingRouteQuery,
} = trackingApi;
