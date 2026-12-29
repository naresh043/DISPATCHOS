import type {
  ApiResponse,
  AutoAssignInput,
  DeliveryAssignmentDto,
  DeliveryDto,
  DispatchScoreBreakdown,
  DriverDto,
  ManualAssignInput,
  RejectOfferInput,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

export interface RankedCandidateDto {
  driver: DriverDto;
  distanceKm: number;
  scoreBreakdown: DispatchScoreBreakdown;
}

export interface QueuedDeliveryItemDto extends DeliveryDto {
  activeOffer: DeliveryAssignmentDto | null;
  attemptsCount: number;
}

export interface DispatchQueueDto {
  deliveries: QueuedDeliveryItemDto[];
  drivers: DriverDto[];
  pendingOffers: DeliveryAssignmentDto[];
}

export interface DriverPendingOfferDto {
  assignment: DeliveryAssignmentDto;
  delivery: DeliveryDto;
}

export interface DriverAssignmentsDto {
  pendingOffers: DriverPendingOfferDto[];
  activeDeliveries: DeliveryDto[];
  recentAssignments: DeliveryAssignmentDto[];
}

export const dispatchApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDispatchQueue: builder.query<DispatchQueueDto, void>({
      query: () => '/dispatch/queue',
      transformResponse: (res: ApiResponse<DispatchQueueDto>) =>
        unwrapApiResponse(res),
      providesTags: ['DispatchQueue'],
    }),

    getDispatchCandidates: builder.query<RankedCandidateDto[], string>({
      query: (deliveryId) =>
        `/dispatch/deliveries/${encodeURIComponent(deliveryId)}/candidates`,
      transformResponse: (res: ApiResponse<RankedCandidateDto[]>) =>
        unwrapApiResponse(res),
      providesTags: (_result, _error, deliveryId) => [
        { type: 'DispatchQueue', id: deliveryId },
        'DispatchQueue',
      ],
    }),

    autoAssign: builder.mutation<DeliveryAssignmentDto, AutoAssignInput>({
      query: (body) => ({
        url: '/dispatch/auto-assign',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryAssignmentDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['DispatchQueue', 'Deliveries', 'Drivers', 'DriverAssignments'],
    }),

    manualAssign: builder.mutation<
      { assignment: DeliveryAssignmentDto; delivery: DeliveryDto },
      ManualAssignInput
    >({
      query: (body) => ({
        url: '/dispatch/assign',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiResponse<{
          assignment: DeliveryAssignmentDto;
          delivery: DeliveryDto;
        }>
      ) => unwrapApiResponse(res),
      invalidatesTags: [
        'DispatchQueue',
        'Deliveries',
        'Drivers',
        'DriverAssignments',
        'CustomerOrders',
      ],
    }),

    acceptOffer: builder.mutation<
      { assignment: DeliveryAssignmentDto; delivery: DeliveryDto },
      { assignmentId: string; notes?: string }
    >({
      query: ({ assignmentId, notes }) => ({
        url: `/dispatch/offers/${encodeURIComponent(assignmentId)}/accept`,
        method: 'POST',
        body: notes ? { notes } : {},
      }),
      transformResponse: (
        res: ApiResponse<{
          assignment: DeliveryAssignmentDto;
          delivery: DeliveryDto;
        }>
      ) => unwrapApiResponse(res),
      invalidatesTags: [
        'DriverAssignments',
        'DispatchQueue',
        'Deliveries',
        'Drivers',
        'MyDriverProfile',
        'CustomerOrders',
      ],
    }),

    rejectOffer: builder.mutation<
      {
        assignment: DeliveryAssignmentDto;
        cascadedOffer: DeliveryAssignmentDto | null;
      },
      { assignmentId: string } & RejectOfferInput
    >({
      query: ({ assignmentId, rejectionReason }) => ({
        url: `/dispatch/offers/${encodeURIComponent(assignmentId)}/reject`,
        method: 'POST',
        body: { rejectionReason },
      }),
      transformResponse: (
        res: ApiResponse<{
          assignment: DeliveryAssignmentDto;
          cascadedOffer: DeliveryAssignmentDto | null;
        }>
      ) => unwrapApiResponse(res),
      invalidatesTags: [
        'DriverAssignments',
        'DispatchQueue',
        'Deliveries',
        'Drivers',
        'MyDriverProfile',
      ],
    }),

    getMyDriverAssignments: builder.query<DriverAssignmentsDto, void>({
      query: () => '/drivers/me/assignments',
      transformResponse: (res: ApiResponse<DriverAssignmentsDto>) =>
        unwrapApiResponse(res),
      providesTags: ['DriverAssignments'],
    }),
  }),
});

export const {
  useGetDispatchQueueQuery,
  useGetDispatchCandidatesQuery,
  useAutoAssignMutation,
  useManualAssignMutation,
  useAcceptOfferMutation,
  useRejectOfferMutation,
  useGetMyDriverAssignmentsQuery,
} = dispatchApi;
