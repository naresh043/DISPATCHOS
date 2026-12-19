import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthSessionDto, AuthTokenResponseDto } from '@dispatchos/shared';

export interface AuthState {
  /** Strictly kept in memory only — NEVER persisted to localStorage or sessionStorage */
  accessToken: string | null;
  expiresInSeconds: number | null;
  session: AuthSessionDto | null;
  isInitialized: boolean;
}

const initialState: AuthState = {
  accessToken: null,
  expiresInSeconds: null,
  session: null,
  isInitialized: false,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(state, action: PayloadAction<AuthTokenResponseDto>) {
      state.accessToken = action.payload.accessToken;
      state.expiresInSeconds = action.payload.expiresInSeconds;
      state.session = action.payload.session;
      state.isInitialized = true;
    },
    setAccessToken(
      state,
      action: PayloadAction<{ accessToken: string; expiresInSeconds: number }>
    ) {
      state.accessToken = action.payload.accessToken;
      state.expiresInSeconds = action.payload.expiresInSeconds;
    },
    setSession(state, action: PayloadAction<AuthSessionDto>) {
      state.session = action.payload;
      state.isInitialized = true;
    },
    setAuthInitialized(state, action: PayloadAction<boolean>) {
      state.isInitialized = action.payload;
    },
    clearAuth(state) {
      state.accessToken = null;
      state.expiresInSeconds = null;
      state.session = null;
      state.isInitialized = true;
    },
  },
});

export const {
  setCredentials,
  setAccessToken,
  setSession,
  setAuthInitialized,
  clearAuth,
} = authSlice.actions;

export const authReducer = authSlice.reducer;
