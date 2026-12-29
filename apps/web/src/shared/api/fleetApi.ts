import type {
  ApiResponse,
  CreateDriverInput,
  CreateHubInput,
  CreateVehicleInput,
  CreateZoneInput,
  DeliveryZoneDto,
  DriverAvailabilityStatus,
  DriverDto,
  HubDto,
  OnboardDriverInput,
  PaginatedResult,
  UpdateDriverAvailabilityInput,
  UpdateDriverInput,
  UpdateDriverMembershipStatusInput,
  UpdateHubInput,
  UpdateVehicleInput,
  UpdateZoneInput,
  VehicleDto,
  VehicleStatus,
  VehicleType,
  ZoneLookupResultDto,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

function toPaginated<T>(res: ApiResponse<T[]>): PaginatedResult<T> {
  return {
    items: res.data,
    page: res.meta.page ?? 1,
    limit: res.meta.limit ?? 20,
    total: res.meta.total ?? res.data.length,
    totalPages: res.meta.totalPages ?? 1,
  };
}

export const fleetApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Hubs
    getHubs: builder.query<
      PaginatedResult<HubDto>,
      { page?: number; limit?: number; isActive?: boolean; search?: string } | void
    >({
      query: (params) => ({
        url: '/hubs',
        params: params ?? { page: 1, limit: 100 },
      }),
      transformResponse: (res: ApiResponse<HubDto[]>) => toPaginated(res),
      providesTags: ['Hubs'],
    }),
    createHub: builder.mutation<HubDto, CreateHubInput>({
      query: (body) => ({
        url: '/hubs',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<HubDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Hubs'],
    }),
    updateHub: builder.mutation<HubDto, { id: string; body: UpdateHubInput }>({
      query: ({ id, body }) => ({
        url: `/hubs/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<HubDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Hubs'],
    }),

    // Delivery Zones
    getZones: builder.query<
      PaginatedResult<DeliveryZoneDto>,
      { page?: number; limit?: number; hubId?: string; isActive?: boolean } | void
    >({
      query: (params) => ({
        url: '/zones',
        params: params ?? { page: 1, limit: 100 },
      }),
      transformResponse: (res: ApiResponse<DeliveryZoneDto[]>) => toPaginated(res),
      providesTags: ['Zones'],
    }),
    createZone: builder.mutation<DeliveryZoneDto, CreateZoneInput>({
      query: (body) => ({
        url: '/zones',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryZoneDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Zones'],
    }),
    updateZone: builder.mutation<
      DeliveryZoneDto,
      { id: string; body: UpdateZoneInput }
    >({
      query: ({ id, body }) => ({
        url: `/zones/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryZoneDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Zones'],
    }),
    disableZone: builder.mutation<DeliveryZoneDto, string>({
      query: (id) => ({
        url: `/zones/${id}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiResponse<DeliveryZoneDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Zones'],
    }),
    lookupZone: builder.query<ZoneLookupResultDto, { lat: number; lng: number }>({
      query: ({ lat, lng }) => ({
        url: '/zones/lookup',
        params: { lat, lng },
      }),
      transformResponse: (res: ApiResponse<ZoneLookupResultDto>) =>
        unwrapApiResponse(res),
    }),

    // Vehicles
    getVehicles: builder.query<
      PaginatedResult<VehicleDto>,
      { page?: number; limit?: number; status?: VehicleStatus; type?: VehicleType } | void
    >({
      query: (params) => ({
        url: '/vehicles',
        params: params ?? { page: 1, limit: 100 },
      }),
      transformResponse: (res: ApiResponse<VehicleDto[]>) => toPaginated(res),
      providesTags: ['Vehicles'],
    }),
    createVehicle: builder.mutation<VehicleDto, CreateVehicleInput>({
      query: (body) => ({
        url: '/vehicles',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<VehicleDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Vehicles'],
    }),
    updateVehicle: builder.mutation<
      VehicleDto,
      { id: string; body: UpdateVehicleInput }
    >({
      query: ({ id, body }) => ({
        url: `/vehicles/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<VehicleDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Vehicles', 'Drivers'],
    }),

    // Drivers
    getDrivers: builder.query<
      PaginatedResult<DriverDto>,
      {
        page?: number;
        limit?: number;
        hubId?: string;
        availabilityStatus?: DriverAvailabilityStatus;
        isVerified?: boolean;
      } | void
    >({
      query: (params) => ({
        url: '/drivers',
        params: params ?? { page: 1, limit: 100 },
      }),
      transformResponse: (res: ApiResponse<DriverDto[]>) => toPaginated(res),
      providesTags: ['Drivers'],
    }),
    createDriver: builder.mutation<DriverDto, CreateDriverInput>({
      query: (body) => ({
        url: '/drivers',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DriverDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Drivers'],
    }),
    onboardDriver: builder.mutation<
      {
        driver: DriverDto;
        passwordSetupSent: boolean;
        welcomeEmailSent: boolean;
        emailMode: 'smtp' | 'console';
        emailError?: string;
        passwordSetupUrl?: string;
      },
      OnboardDriverInput
    >({
      query: (body) => ({
        url: '/drivers/onboard',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiResponse<{
          driver: DriverDto;
          passwordSetupSent: boolean;
          welcomeEmailSent: boolean;
          emailMode: 'smtp' | 'console';
          emailError?: string;
          passwordSetupUrl?: string;
        }>
      ) => unwrapApiResponse(res),
      invalidatesTags: ['Drivers', 'OrganizationMembers'],
    }),
    updateDriver: builder.mutation<
      DriverDto,
      { id: string; body: UpdateDriverInput }
    >({
      query: ({ id, body }) => ({
        url: `/drivers/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<DriverDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Drivers', 'MyDriverProfile'],
    }),
    deleteDriver: builder.mutation<
      { id: string; deleted: true; membershipRevoked: boolean },
      string
    >({
      query: (id) => ({
        url: `/drivers/${id}`,
        method: 'DELETE',
      }),
      transformResponse: (
        res: ApiResponse<{ id: string; deleted: true; membershipRevoked: boolean }>
      ) => unwrapApiResponse(res),
      invalidatesTags: ['Drivers', 'OrganizationMembers', 'MyDriverProfile'],
    }),
    updateDriverMembershipStatus: builder.mutation<
      DriverDto,
      { id: string; body: UpdateDriverMembershipStatusInput }
    >({
      query: ({ id, body }) => ({
        url: `/drivers/${id}/membership-status`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<DriverDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Drivers', 'OrganizationMembers'],
    }),

    // Driver Self-Service
    getMyDriverProfile: builder.query<DriverDto, void>({
      query: () => '/drivers/me',
      transformResponse: (res: ApiResponse<DriverDto>) => unwrapApiResponse(res),
      providesTags: ['MyDriverProfile'],
    }),
    updateMyAvailability: builder.mutation<
      DriverDto,
      UpdateDriverAvailabilityInput
    >({
      query: (body) => ({
        url: '/drivers/me/availability',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<DriverDto>) => unwrapApiResponse(res),
      invalidatesTags: ['MyDriverProfile', 'Drivers'],
    }),
  }),
});

export const {
  useGetHubsQuery,
  useCreateHubMutation,
  useUpdateHubMutation,
  useGetZonesQuery,
  useCreateZoneMutation,
  useUpdateZoneMutation,
  useDisableZoneMutation,
  useLazyLookupZoneQuery,
  useGetVehiclesQuery,
  useCreateVehicleMutation,
  useUpdateVehicleMutation,
  useGetDriversQuery,
  useCreateDriverMutation,
  useOnboardDriverMutation,
  useUpdateDriverMutation,
  useDeleteDriverMutation,
  useUpdateDriverMembershipStatusMutation,
  useGetMyDriverProfileQuery,
  useUpdateMyAvailabilityMutation,
} = fleetApi;
