import type { User, RegisterRequest } from '@/types/auth.ts'

export type UpdateUserRequest = Partial<
  Pick<User, 'firstName' | 'lastName' | 'institution' | 'jobTitle' | 'role'>
> & { active?: boolean }

export type CreateUserRequest = RegisterRequest
