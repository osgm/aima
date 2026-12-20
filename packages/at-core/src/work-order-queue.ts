import type { WorkOrder } from "./types.js";

export const DEFAULT_WORK_ORDER_PRIORITY = 0;

/** 调度派发与 next 执行：priority 越大越先；同优先级按创建时间 */
export function compareWorkOrdersForQueue(a: WorkOrder, b: WorkOrder): number {
  const d = b.priority - a.priority;
  if (d !== 0) return d;
  return a.createdAt.localeCompare(b.createdAt);
}

export function sortWorkOrdersForQueue(orders: WorkOrder[]): WorkOrder[] {
  return [...orders].sort(compareWorkOrdersForQueue);
}