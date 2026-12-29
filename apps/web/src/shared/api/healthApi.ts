import { baseApi, unwrapApiResponse } from './baseApi';
import type { ApiResponse, HealthData } from '@/shared/types/api';

export const healthApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getHealth: builder.query<HealthData, void>({
      query: () => '/health',
      transformResponse: (response: ApiResponse<HealthData>) =>
        unwrapApiResponse(response),
      providesTags: ['Health'],
    }),
  }),
});

export const { useGetHealthQuery } = healthApi;
