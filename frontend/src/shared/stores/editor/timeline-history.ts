export interface TimelineHistory {
  undoStack: string[]
  redoStack: string[]
  limit: number
}

export function createTimelineHistory(limit = 100): TimelineHistory {
  return {
    undoStack: [],
    redoStack: [],
    limit,
  }
}

export function recordTimelineEdit(history: TimelineHistory, beforeEdit: string): void {
  history.undoStack.push(beforeEdit)
  if (history.undoStack.length > history.limit) history.undoStack.shift()
  history.redoStack = []
}

export function undoTimelineEdit(
  history: TimelineHistory,
  currentState: string,
): string | null {
  const previous = history.undoStack.pop()
  if (previous === undefined) return null
  history.redoStack.push(currentState)
  if (history.redoStack.length > history.limit) history.redoStack.shift()
  return previous
}

export function redoTimelineEdit(
  history: TimelineHistory,
  currentState: string,
): string | null {
  const next = history.redoStack.pop()
  if (next === undefined) return null
  history.undoStack.push(currentState)
  if (history.undoStack.length > history.limit) history.undoStack.shift()
  return next
}

export function clearTimelineHistory(history: TimelineHistory): void {
  history.undoStack = []
  history.redoStack = []
}
