// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReorderableEditableTable } from './reorderable-editable-table'

const columns = [{ key: 'name', header: 'Nombre' }]

function renderTable(readOnly?: boolean) {
  return render(
    <ReorderableEditableTable
      columns={columns}
      rows={[
        {
          id: 'r1',
          cells: [<span key="n">Cambio de aceite</span>],
          onEdit: vi.fn(),
          onDelete: vi.fn(),
        },
      ]}
      addLabel="Añadir línea"
      onAdd={vi.fn()}
      readOnly={readOnly}
    />,
  )
}

describe('ReorderableEditableTable', () => {
  it('en modo editable muestra añadir, reordenar, editar y eliminar', () => {
    renderTable()
    expect(screen.getByRole('button', { name: /Añadir línea/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reordenar fila' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar fila' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar fila' })).toBeInTheDocument()
  })

  it('en modo solo lectura muestra el contenido sin ningún botón', () => {
    renderTable(true)
    expect(screen.getByText('Cambio de aceite')).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
