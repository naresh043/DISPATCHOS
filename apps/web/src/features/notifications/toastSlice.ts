import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  durationMs: number;
}

interface ToastState {
  items: ToastItem[];
}

const initialState: ToastState = {
  items: [],
};

const toastSlice = createSlice({
  name: 'toasts',
  initialState,
  reducers: {
    pushToast(
      state,
      action: PayloadAction<{
        id?: string;
        title: string;
        description?: string;
        variant?: ToastVariant;
        durationMs?: number;
      }>
    ) {
      const id =
        action.payload.id ??
        `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      state.items.push({
        id,
        title: action.payload.title,
        description: action.payload.description,
        variant: action.payload.variant ?? 'info',
        durationMs: action.payload.durationMs ?? 4000,
      });
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.items = state.items.filter((item) => item.id !== action.payload);
    },
    clearToasts(state) {
      state.items = [];
    },
  },
});

export const { pushToast, dismissToast, clearToasts } = toastSlice.actions;
export const toastReducer = toastSlice.reducer;
