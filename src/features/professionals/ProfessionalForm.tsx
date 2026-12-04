import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { selectClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { professionalSchema, type ProfessionalValues } from './professionalForms'
import { licenseKindLabels, licenseKinds, professionalName, provinces } from './professionalRules'
import { listDisciplines, saveProfessional, type Professional } from './professionalsApi'

/** Alta y edición de los datos del profesional. Devuelve el id al guardar. */
export function ProfessionalForm({ professional, onDone }: { professional?: Professional | undefined; onDone: (id: string, message: string) => void }) {
  const { current } = useInstitution()
  const disciplines = useQuery({ queryKey: ['disciplines', current.id], queryFn: () => listDisciplines(current.id) })
  const { register, handleSubmit, control, formState } = useForm<ProfessionalValues>({
    resolver: schemaResolver(professionalSchema),
    defaultValues: {
      firstName: professional?.first_name ?? '',
      lastName: professional?.last_name ?? '',
      disciplineId: professional?.discipline_id ?? '',
      licenseKind: (professional?.license_kind ?? '') as ProfessionalValues['licenseKind'],
      licenseProvince: professional?.license_province ?? 'AR-M',
      licenseNumber: professional?.license_number ?? '',
      phone: professional?.phone ?? '',
      email: professional?.email ?? '',
      appointmentMinutes: professional?.appointment_minutes?.toString() ?? '',
    },
  })
  const licenseKind = useWatch({ control, name: 'licenseKind' })
  const mutation = useMutation({
    mutationFn: (values: ProfessionalValues) => saveProfessional(current.id, values, professional?.id),
    onSuccess: (id, values) => {
      const name = professionalName({ first_name: values.firstName.trim(), last_name: values.lastName.trim() })
      onDone(id, professional === undefined ? `Agregamos a ${name}.` : `Guardamos los datos de ${name}.`)
    },
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="firstName" label="Nombre" error={errors.firstName?.message} inputProps={{ autoComplete: 'off', ...register('firstName') }} />
        <FormField id="lastName" label="Apellido" error={errors.lastName?.message} inputProps={{ autoComplete: 'off', ...register('lastName') }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="disciplineId" className="text-[0.84rem] font-semibold">
          Disciplina
        </label>
        <select id="disciplineId" {...register('disciplineId')} aria-invalid={errors.disciplineId !== undefined} className={selectClass}>
          <option value="">{disciplines.isPending ? 'Cargando…' : 'Elegí una'}</option>
          {disciplines.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {errors.disciplineId && <p className="text-[0.84rem] text-danger">{errors.disciplineId.message}</p>}
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-[0.84rem] font-semibold">Matrícula</legend>
        <div className="flex flex-wrap gap-2">
          <label className="flex min-h-10 items-center gap-2 rounded-control border border-line px-3 has-checked:border-primary has-checked:bg-primary-soft">
            <input type="radio" value="" {...register('licenseKind')} className="size-4 accent-primary" />
            No tiene
          </label>
          {licenseKinds.map((kind) => (
            <label key={kind} className="flex min-h-10 items-center gap-2 rounded-control border border-line px-3 has-checked:border-primary has-checked:bg-primary-soft">
              <input type="radio" value={kind} {...register('licenseKind')} className="size-4 accent-primary" />
              {licenseKindLabels[kind]}
            </label>
          ))}
        </div>
        {licenseKind !== '' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {licenseKind === 'provincial' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="licenseProvince" className="text-[0.84rem] font-semibold">
                  Provincia
                </label>
                <select id="licenseProvince" {...register('licenseProvince')} className={selectClass}>
                  {provinces.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
                {errors.licenseProvince && <p className="text-[0.84rem] text-danger">{errors.licenseProvince.message}</p>}
              </div>
            )}
            <FormField id="licenseNumber" label="Número" error={errors.licenseNumber?.message} inputProps={{ autoComplete: 'off', ...register('licenseNumber') }} />
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="phone" label="Teléfono (opcional)" inputProps={{ type: 'tel', autoComplete: 'off', ...register('phone') }} />
        <FormField id="email" label="Email (opcional)" error={errors.email?.message} inputProps={{ type: 'email', autoComplete: 'off', ...register('email') }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <FormField
          id="appointmentMinutes"
          label="Duración de sus turnos, en minutos (opcional)"
          error={errors.appointmentMinutes?.message}
          inputProps={{ type: 'number', inputMode: 'numeric', min: 5, max: 480, step: 5, ...register('appointmentMinutes') }}
        />
        <p className="text-[0.8rem] text-ink-3">Dejala vacía para usar la duración de la clínica. Cambiarla cambia su agenda al instante.</p>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}
