/** Kept for the chat and swap features; everything goes through the one shared client. */
export { api as apiClient, ApiError } from '../api/client'
export type { ApiResponse, PaginatedResponse } from '../api/client'
