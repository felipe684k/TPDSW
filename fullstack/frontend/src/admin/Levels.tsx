import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { levelService, sortLevelsByProgression, type Level } from '../biz/services/level.service'
import DataTable from '../shared/components/DataTable'
import Modal from '../shared/components/Modal'
import FormInput from '../shared/components/FormInput'
import FormSelect from '../shared/components/FormSelect'
import { theme } from '../shared/theme'

export default function Levels() {
  const [levels, setLevels] = useState<Level[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCode, setEditingCode] = useState<number | null>(null)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [levelToDelete, setLevelToDelete] = useState<Level | null>(null)

  const [name, setName] = useState('')
  const [nextLevelCode, setNextLevelCode] = useState('')

  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [formError, setFormError] = useState('')
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'danger' } | null>(null)

  const showToast = (text: string, type: 'success' | 'danger') => {
    setToast({ text, type })
    setTimeout(() => setToast(null), type === 'success' ? 3000 : 4000)
  }

  const fetchLevels = async () => {
    setIsLoading(true)
    try {
      const data = await levelService.getLevels()
      setLevels(sortLevelsByProgression(data))
      setErrorMsg('')
    } catch (error) {
      console.error(error)
      setErrorMsg('Error al cargar los niveles')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchLevels()
  }, [])

  const handleOpenModal = (level?: Level) => {
    if (level) {
      setEditingCode(level.level_code ?? null)
      setName(level.name)
      setNextLevelCode(level.next_level_code ? String(level.next_level_code) : '')
    } else {
      setEditingCode(null)
      setName('')
      setNextLevelCode('')
    }
    setFormError('')
    setModalOpen(true)
    setToast(null)
  }

  const promptDelete = (level: Level) => {
    setLevelToDelete(level)
    setDeleteModalOpen(true)
    setToast(null)
  }

  const executeDelete = async () => {
    if (!levelToDelete?.level_code) return
    setIsLoading(true)
    try {
      await levelService.deleteLevel(levelToDelete.level_code)
      setDeleteModalOpen(false)
      setLevelToDelete(null)
      showToast('Nivel eliminado exitosamente', 'success')
      fetchLevels()
    } catch (error) {
      setDeleteModalOpen(false)
      setLevelToDelete(null)
      showToast(error instanceof Error ? error.message : 'Error al eliminar el nivel', 'danger')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setFormError('El nombre del nivel es obligatorio')
      return
    }

    setIsLoading(true)
    setFormError('')
    try {
      const payload = {
        name: name.trim(),
        next_level_code: nextLevelCode ? Number(nextLevelCode) : null,
      }

      if (editingCode) {
        await levelService.updateLevel(editingCode, payload)
      } else {
        await levelService.createLevel(payload)
      }

      setModalOpen(false)
      showToast(editingCode ? 'Nivel actualizado exitosamente' : 'Nivel creado con éxito', 'success')
      fetchLevels()
    } catch (error) {
      console.error(error)
      setFormError(error instanceof Error ? error.message : 'Error al guardar el nivel')
    } finally {
      setIsLoading(false)
    }
  }

  const getNextLevelName = (level: Level) => {
    if (level.NextLevel?.name) return level.NextLevel.name
    if (!level.next_level_code) return null
    return levels.find((l) => l.level_code === level.next_level_code)?.name || `Código #${level.next_level_code}`
  }

  const nextLevelOptions = [
    { value: '', label: 'Ninguno (último nivel)' },
    ...levels
      .filter((l) => l.level_code !== undefined && l.level_code !== editingCode)
      .map((l) => ({
        value: String(l.level_code),
        label: l.name,
      })),
  ]

  const columns = [
    {
      header: 'Código',
      render: (l: Level) => (
        <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
          #{l.level_code}
        </span>
      ),
    },
    {
      header: 'Nombre del Nivel',
      render: (l: Level) => (
        <span className="flex items-center gap-2 font-semibold text-slate-700">
          <span className="w-6 h-6 rounded bg-blue-100 text-blue-600 flex items-center justify-center text-[11px] font-bold">
            {l.name.slice(0, 2).toUpperCase()}
          </span>
          {l.name}
        </span>
      ),
    },
    {
      header: 'Nivel Siguiente (Correlatividad)',
      render: (l: Level) => {
        const nextName = getNextLevelName(l)
        return nextName ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
            → {nextName}
          </span>
        ) : (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">
            Último nivel
          </span>
        )
      },
    },
    {
      header: 'Acciones',
      align: 'right' as const,
      render: (l: Level) => (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => handleOpenModal(l)}
            className="text-slate-600 hover:text-indigo-600 font-semibold text-xs transition-colors cursor-pointer"
          >
            ✎ Editar
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => promptDelete(l)}
            className="text-rose-500 hover:text-rose-700 font-semibold text-xs transition-colors cursor-pointer"
          >
            🗑 Eliminar
          </button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-800">Niveles</h1>
          <p className="text-xs text-slate-500 mt-1">
            Administración de los niveles académicos y su orden de progresión.
          </p>
        </div>
        <button
          onClick={() => handleOpenModal()}
          className={theme.button.primary}
        >
          + Registrar Nivel
        </button>
      </div>

      {toast && createPortal(
        <div className={`fixed bottom-6 right-6 z-[200] bg-white border px-5 py-4 rounded-xl shadow-2xl flex items-center gap-3 transition-all duration-300 transform translate-y-0 opacity-100 ${
          toast.type === 'success'
            ? 'border-emerald-500/50 text-emerald-600 shadow-emerald-900/20'
            : 'border-rose-500/50 text-rose-600 shadow-rose-900/20'
        }`}>
          <span className="text-lg">{toast.type === 'success' ? '✅' : '🗑️'}</span>
          <span className="font-medium text-sm tracking-wide">{toast.text}</span>
        </div>,
        document.body
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {levels.length > 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Orden de Progresión Actual
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {levels.map((l, idx) => (
              <div key={l.level_code ?? l.name} className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 text-xs font-semibold">
                  {l.name}
                </span>
                {idx < levels.length - 1 && (
                  <span className="text-slate-400 text-xs font-bold">→</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <DataTable
        title="Lista de Niveles"
        columns={columns}
        data={levels}
        totalCount={levels.length}
        emptyMessage={isLoading ? 'Cargando niveles...' : 'No hay niveles registrados.'}
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCode ? '🎓 Editar Nivel' : '🎓 Registrar Nuevo Nivel'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 rounded text-xs font-medium transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="levelForm"
              disabled={isLoading}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-medium shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? 'Guardando...' : 'Guardar Nivel'}
            </button>
          </>
        }
      >
        <form id="levelForm" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <FormInput
            label="Nombre del Nivel *"
            type="text"
            required
            placeholder="ej. A1 - Principiante"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <FormSelect
            label="Nivel Siguiente"
            value={nextLevelCode}
            onChange={(e) => setNextLevelCode(e.target.value)}
            options={nextLevelOptions}
          />
          <p className="text-[11px] text-slate-400">
            Define el nivel al que promueve el alumno luego de aprobar un curso de este nivel.
          </p>
        </form>
      </Modal>

      <Modal
        isOpen={deleteModalOpen}
        onClose={() => { setDeleteModalOpen(false); setLevelToDelete(null) }}
        isDanger={true}
        maxWidth="max-w-sm"
        footer={
          <div className="flex gap-2 w-full">
            <button
              type="button"
              onClick={() => { setDeleteModalOpen(false); setLevelToDelete(null) }}
              className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-medium transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={executeDelete}
              className="flex-1 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoading ? 'Eliminando...' : 'Eliminar'}
            </button>
          </div>
        }
      >
        <div className="text-center">
          <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-500 flex items-center justify-center text-xl mx-auto mb-3">
            ⚠️
          </div>
          <h3 className="text-lg font-bold text-slate-800 mb-2">
            ¿Eliminar {levelToDelete?.name || 'Nivel'}?
          </h3>
          <p className="text-xs text-slate-500 mb-2">
            Solo se puede eliminar si no tiene cursos asociados ni alumnos con ese nivel en su historial.
          </p>
        </div>
      </Modal>
    </div>
  )
}
