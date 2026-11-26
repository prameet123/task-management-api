import { TaskStatus } from '../generated/prisma/browser';

export type status =
  'success' | 'error' | 'pending' | 'in-progress' | 'completed';
export type taskStatus = (typeof TaskStatus)[keyof typeof TaskStatus];

export interface Task {
  title: string;
  status: taskStatus;
}
export interface TasksResponse<T> {
  success: boolean;
  data: T;
}
export interface meta {
  totalTasks: number;
  currentPage: number;
  limit: number;
  totalPages: number;
}
export interface TasksResponsePagination<T> {
  success: boolean;
  data: T;
  meta: meta;
}
export enum TaskSortBy {
  CREATED_AT = 'createdAt',
  UPDATED_AT = 'updatedAt',
  TITLE = 'title',
}