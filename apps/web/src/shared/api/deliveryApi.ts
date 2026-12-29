import type {
  ApiResponse,
  CancelDeliveryInput,
  CreateApiKeyInput,
  CreateDeliveryInput,
  CustomerBookDeliveryInput,
  CustomerOrderDto,
  DeliveryDto,
  DeliveryQuoteInput,
  DeliveryStatus,
  PaginatedResult,
  PaymentStatus,
  PublicTrackingDto,
  RateDeliveryInput,
  UpdateDeliveryStatusInput,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

export interface ComputedQuoteDto {
  distanceKm: number;
  estimatedMinutes: number;
  routeSource: 'osrm' | 'haversine-fallback';
  zoneId: string | null;
  zoneName: string | null;
  hubId: string | null;
  hubName: string | null;
  baseMinor: number;
  distanceMinor: number;
  expressSurchargeMinor: number;
  totalMinor: number;
  currency: string;
  slaMinutes: number;
}

export interface BulkCsvResultDto {
  totalRows: number;
  createdCount: number;
  failedCount: number;
  mode: 'partial' | 'atomic';
  created: DeliveryDto[];
  errors: Array<{
    rowNumber: number;
    externalReferenceId?: string;
    errors: string[];
  }>;
}

export interface PublicOrgDto {
  id: string;
  name: string;
  slug: string;
  organizationType: string;
  currency: string;
}

export interface ApiKeyPublicDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  webhookUrl: string | null;
  hasWebhookSecret: boolean;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreateApiKeyResponseDto {
  apiKey: ApiKeyPublicDto;
  rawKey: string;
  webhookSecret: string | null;
}

export interface GeocodeResultDto {
  label: string;
  lat: number;
  lng: number;
}

function toPaginated<T>(res: ApiResponse<T[]>): PaginatedResult<T> {
  return {
    items: res.data,
    page: res.meta.page ?? 1,
    limit: res.meta.limit ?? 20,
    total: res.meta.total ?? res.data.length,
    totalPages: res.meta.totalPages ?? 1,
  };
}

export const deliveryApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicOrgs: builder.query<PublicOrgDto[], void>({
      query: () => '/deliveries/organizations/public',
      transformResponse: (res: ApiResponse<PublicOrgDto[]>) =>
        unwrapApiResponse(res),
      providesTags: ['PublicOrgs'],
    }),

    getQuote: builder.mutation<ComputedQuoteDto, DeliveryQuoteInput>({
      query: (body) => ({
        url: '/deliveries/quote',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<ComputedQuoteDto>) =>
        unwrapApiResponse(res),
    }),

    getDeliveries: builder.query<
      PaginatedResult<DeliveryDto>,
      {
        page?: number;
        limit?: number;
        status?: DeliveryStatus;
        paymentStatus?: PaymentStatus;
        hubId?: string;
        search?: string;
      } | void
    >({
      query: (params) => ({
        url: '/deliveries',
        params: params ?? { page: 1, limit: 50 },
      }),
      transformResponse: (res: ApiResponse<DeliveryDto[]>) => toPaginated(res),
      providesTags: ['Deliveries'],
    }),

    createDelivery: builder.mutation<DeliveryDto, CreateDeliveryInput>({
      query: (body) => ({
        url: '/deliveries',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Deliveries'],
    }),

    bulkImportCsv: builder.mutation<
      BulkCsvResultDto,
      { csvText: string; hubId?: string; mode?: 'partial' | 'atomic' }
    >({
      query: (body) => ({
        url: '/deliveries/bulk-csv',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<BulkCsvResultDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['Deliveries'],
    }),

    updateDeliveryStatus: builder.mutation<
      DeliveryDto,
      { id: string; body: UpdateDeliveryStatusInput }
    >({
      query: ({ id, body }) => ({
        url: `/deliveries/${id}/status`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Deliveries', 'CustomerOrders', 'DriverAssignments', 'DispatchQueue'],
    }),

    cancelDelivery: builder.mutation<
      DeliveryDto,
      { id: string; body: CancelDeliveryInput }
    >({
      query: ({ id, body }) => ({
        url: `/deliveries/${id}/cancel`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryDto>) => unwrapApiResponse(res),
      invalidatesTags: ['Deliveries', 'CustomerOrders', 'DriverAssignments', 'DispatchQueue'],
    }),

    // Customer Portal
    getMyCustomerOrders: builder.query<
      PaginatedResult<CustomerOrderDto>,
      { page?: number; limit?: number } | void
    >({
      query: (params) => ({
        url: '/deliveries/customer/mine',
        params: params ?? { page: 1, limit: 25 },
      }),
      transformResponse: (res: ApiResponse<CustomerOrderDto[]>) => toPaginated(res),
      providesTags: ['CustomerOrders'],
    }),

    bookCustomerDelivery: builder.mutation<
      CustomerOrderDto,
      CustomerBookDeliveryInput
    >({
      query: (body) => ({
        url: '/deliveries/customer/book',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<CustomerOrderDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['CustomerOrders', 'Deliveries', 'AuthSession'],
    }),

    cancelCustomerOrder: builder.mutation<
      DeliveryDto,
      { id: string; body: CancelDeliveryInput }
    >({
      query: ({ id, body }) => ({
        url: `/deliveries/customer/${id}/cancel`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryDto>) => unwrapApiResponse(res),
      invalidatesTags: ['CustomerOrders', 'Deliveries'],
    }),

    rateCustomerOrder: builder.mutation<
      CustomerOrderDto,
      { id: string; body: RateDeliveryInput }
    >({
      query: ({ id, body }) => ({
        url: `/deliveries/${id}/rate`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<CustomerOrderDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['CustomerOrders', 'Deliveries'],
    }),

    // Public Tracking
    getPublicTracking: builder.query<PublicTrackingDto, string>({
      query: (token) => `/track/${encodeURIComponent(token)}`,
      transformResponse: (res: ApiResponse<PublicTrackingDto>) =>
        unwrapApiResponse(res),
    }),

    // Developer API Keys
    getApiKeys: builder.query<ApiKeyPublicDto[], void>({
      query: () => '/organizations/api-keys',
      transformResponse: (res: ApiResponse<ApiKeyPublicDto[]>) =>
        unwrapApiResponse(res),
      providesTags: ['ApiKeys'],
    }),

    createApiKey: builder.mutation<CreateApiKeyResponseDto, CreateApiKeyInput>({
      query: (body) => ({
        url: '/organizations/api-keys',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<CreateApiKeyResponseDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['ApiKeys'],
    }),

    revokeApiKey: builder.mutation<ApiKeyPublicDto, string>({
      query: (id) => ({
        url: `/organizations/api-keys/${id}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiResponse<ApiKeyPublicDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['ApiKeys'],
    }),

    // Geocoding Proxy
    searchAddress: builder.query<GeocodeResultDto[], string>({
      query: (q) => ({ url: '/geocode/search', params: { q } }),
      transformResponse: (res: ApiResponse<GeocodeResultDto[]>) =>
        unwrapApiResponse(res),
    }),
  }),
});

export const {
  useGetPublicOrgsQuery,
  useGetQuoteMutation,
  useGetDeliveriesQuery,
  useCreateDeliveryMutation,
  useBulkImportCsvMutation,
  useUpdateDeliveryStatusMutation,
  useCancelDeliveryMutation,
  useGetMyCustomerOrdersQuery,
  useBookCustomerDeliveryMutation,
  useCancelCustomerOrderMutation,
  useRateCustomerOrderMutation,
  useGetPublicTrackingQuery,
  useGetApiKeysQuery,
  useCreateApiKeyMutation,
  useRevokeApiKeyMutation,
  useLazySearchAddressQuery,
} = deliveryApi;
