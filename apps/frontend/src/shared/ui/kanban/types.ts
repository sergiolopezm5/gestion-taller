export type KanbanColumnBase = {
  id: string
}

export type KanbanItemsByColumn<TItem> = Record<string, TItem[]>

export type KanbanCommitMeta<TItem> = {
  itemId: string
  fromColumnId: string
  toColumnId: string
  sameColumn: boolean
  previousItems: KanbanItemsByColumn<TItem>
  nextItems: KanbanItemsByColumn<TItem>
}
