import type {
  ApiResponse,
  CompleteDeliveryInput,
  DeliveryDto,
  DeliveryProofSummaryDto,
  FailDeliveryInput,
  SettlePaymentInput,
  UploadProofInput,
  VerifyOtpInput,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

export interface CustomerOtpDto {
  otp: string;
  expiresAt: string;
  verified: boolean;
}

export const podApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCustomerOtp: builder.query<CustomerOtpDto, string>({
      query: (deliveryId) =>
        `/deliveries/${encodeURIComponent(deliveryId)}/otp`,
      transformResponse: (res: ApiResponse<CustomerOtpDto>) =>
        unwrapApiResponse(res),
      providesTags: (_res, _err, deliveryId) => [
        { type: 'CustomerOtp', id: deliveryId },
      ],
    }),

    getDeliveryProof: builder.query<DeliveryProofSummaryDto | null, string>({
      query: (deliveryId) =>
        `/deliveries/${encodeURIComponent(deliveryId)}/proof`,
      transformResponse: (res: ApiResponse<DeliveryProofSummaryDto | null>) =>
        unwrapApiResponse(res),
      providesTags: (_res, _err, deliveryId) => [
        { type: 'DeliveryProof', id: deliveryId },
      ],
    }),

    verifyDeliveryOtp: builder.mutation<
      DeliveryProofSummaryDto,
      { deliveryId: string; body: VerifyOtpInput }
    >({
      query: ({ deliveryId, body }) => ({
        url: `/deliveries/${encodeURIComponent(deliveryId)}/verify-otp`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryProofSummaryDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: (_res, _err, { deliveryId }) => [
        { type: 'DeliveryProof', id: deliveryId },
        { type: 'CustomerOtp', id: deliveryId },
      ],
    }),

    uploadDeliveryProof: builder.mutation<
      DeliveryProofSummaryDto,
      { deliveryId: string; body: UploadProofInput }
    >({
      query: ({ deliveryId, body }) => ({
        url: `/deliveries/${encodeURIComponent(deliveryId)}/proof`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryProofSummaryDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: (_res, _err, { deliveryId }) => [
        { type: 'DeliveryProof', id: deliveryId },
      ],
    }),

    completeDelivery: builder.mutation<
      { delivery: DeliveryDto; proof: DeliveryProofSummaryDto },
      { deliveryId: string; body: CompleteDeliveryInput }
    >({
      query: ({ deliveryId, body }) => ({
        url: `/deliveries/${encodeURIComponent(deliveryId)}/complete`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiResponse<{ delivery: DeliveryDto; proof: DeliveryProofSummaryDto }>
      ) => unwrapApiResponse(res),
      invalidatesTags: (_res, _err, { deliveryId }) => [
        { type: 'DeliveryProof', id: deliveryId },
        { type: 'CustomerOtp', id: deliveryId },
        'Deliveries',
        'DriverAssignments',
        'MyDriverProfile',
        'CustomerOrders',
        'DispatchQueue',
      ],
    }),

    failDelivery: builder.mutation<
      { delivery: DeliveryDto; proof: DeliveryProofSummaryDto },
      { deliveryId: string; body: FailDeliveryInput }
    >({
      query: ({ deliveryId, body }) => ({
        url: `/deliveries/${encodeURIComponent(deliveryId)}/fail`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiResponse<{ delivery: DeliveryDto; proof: DeliveryProofSummaryDto }>
      ) => unwrapApiResponse(res),
      invalidatesTags: (_res, _err, { deliveryId }) => [
        { type: 'DeliveryProof', id: deliveryId },
        'Deliveries',
        'DriverAssignments',
        'MyDriverProfile',
        'CustomerOrders',
        'DispatchQueue',
      ],
    }),

    settleDeliveryPayment: builder.mutation<
      DeliveryDto,
      { deliveryId: string; body: SettlePaymentInput }
    >({
      query: ({ deliveryId, body }) => ({
        url: `/deliveries/${encodeURIComponent(deliveryId)}/payment/settle`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<DeliveryDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: [
        'Deliveries',
        'DriverAssignments',
        'CustomerOrders',
      ],
    }),
  }),
});

export const {
  useGetCustomerOtpQuery,
  useGetDeliveryProofQuery,
  useVerifyDeliveryOtpMutation,
  useUploadDeliveryProofMutation,
  useCompleteDeliveryMutation,
  useFailDeliveryMutation,
  useSettleDeliveryPaymentMutation,
} = podApi;
