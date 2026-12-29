import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { FormField } from "../../components/FormField";
import { Modal } from "../../components/Modal";
import {
  Notice,
  primaryButtonClass,
  tertiaryButtonClass,
} from "../../components/Notice";
import { secondaryButtonClass, selectClass } from "../../components/Panel";
import { useInstitution } from "../institutions/institutionContext";
import { formatLongDay, mendozaDateTime } from "../schedule/agendaRules";
import {
  correctAdministrationTime,
  medicationRound,
  recordAdministration,
} from "./medicationApi";
import {
  administeredTimeError,
  administrationLabel,
  doseState,
  focusSlot,
  groupBySlot,
  notGivenReasons,
  opensAt,
  resolveTime,
  type Administration,
  type Round,
  type RoundDose,
  type RoundPatient,
  type RoundPrn,
} from "./roundRules";

type Dialog =
  | { kind: "time"; patient: RoundPatient; dose: RoundDose }
  | { kind: "prn"; patient: RoundPatient; prn: RoundPrn }
  | { kind: "notGiven"; patient: RoundPatient; dose: RoundDose }
  | {
      kind: "correct";
      patient: RoundPatient;
      label: string;
      administration: Administration;
      scheduledAt: string | null;
    }
  | null;

const stateBadge: Record<string, { label: string; className: string }> = {
  administered: { label: "Administrada", className: "bg-ok-soft text-ok" },
  not_administered: {
    label: "No administrada",
    className: "bg-sunk text-ink-2",
  },
  late: { label: "Atrasada", className: "bg-danger-soft text-danger" },
  due: { label: "A horario", className: "bg-warn-soft text-ink" },
  too_early: { label: "Más tarde", className: "bg-sunk text-ink-3" },
};

/** Ronda de administración (flujo 15, ADR 0027): pensada para el celular, con el paciente adelante. */
export function RoundPage() {
  const { current } = useInstitution();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  // Se recarga cada minuto: los estados (a horario, atrasada) dependen de la hora.
  const round = useQuery({
    queryKey: ["medication-round", current.id],
    queryFn: () => medicationRound(current.id),
    refetchInterval: 60_000,
  });

  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    void queryClient.invalidateQueries({
      queryKey: ["medication-round", current.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["patient-administrations"],
    });
  };

  if (round.data === null) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Ronda</h1>
        <p className="mt-2 text-ink-2">Tu rol no ve la ronda de medicación.</p>
      </section>
    );
  }
  if (round.isError)
    return <Notice tone="danger">{round.error.message}</Notice>;
  if (round.isPending) {
    return (
      <p role="status" className="text-ink-3">
        Cargando…
      </p>
    );
  }

  const r = round.data;
  const now = new Date(round.dataUpdatedAt);
  const slots = groupBySlot(r.patients);
  const selected =
    slot ??
    focusSlot(slots, now, r.earlyMinutes, r.lateMinutes) ??
    slots[0]?.time ??
    null;
  const items = slots.find((s) => s.time === selected)?.items ?? [];
  const withPrn = r.patients.filter((p) => p.prn.length > 0);

  return (
    <section className="flex max-w-[720px] flex-col gap-4">
      <div>
        <h1 className="text-[1.6rem] font-semibold">Ronda</h1>
        <p className="mt-1 text-ink-2">
          {formatLongDay(r.date)} ·{" "}
          {r.patients.length === 1
            ? "1 internado"
            : `${r.patients.length} internados`}
        </p>
      </div>
      {notice !== null && <Notice tone="ok">{notice}</Notice>}

      {slots.length === 0 ? (
        <p className="text-ink-2">No hay tomas con horario para hoy.</p>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Horarios"
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          >
            {slots.map((s) => {
              const pending = s.items.filter(
                (i) => i.dose.administration === null,
              ).length;
              const active = s.time === selected;
              return (
                <button
                  key={s.time}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSlot(s.time)}
                  className={`flex h-11 shrink-0 items-center gap-2 rounded-control border px-3 font-semibold ${active ? "border-primary bg-primary-soft" : "border-line bg-surface"}`}
                >
                  {s.time}
                  <span
                    className={`rounded-full px-1.5 text-[0.78rem] ${pending === 0 ? "bg-ok-soft text-ok" : "bg-sunk text-ink-2"}`}
                  >
                    {pending === 0 ? "✓" : pending}
                  </span>
                </button>
              );
            })}
          </div>

          <ul
            className="flex flex-col gap-3"
            aria-label={`Tomas de las ${selected ?? ""}`}
          >
            {items.map(({ patient, dose }) => {
              const state = doseState(dose, now, r.earlyMinutes, r.lateMinutes);
              const badge = stateBadge[state] ?? { label: "", className: "" };
              const a = dose.administration;
              return (
                <li
                  key={`${dose.orderId}-${dose.scheduledTime}`}
                  className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/pacientes/${patient.patientId}`}
                        className="font-semibold hover:underline"
                      >
                        {patient.patientName}
                      </Link>
                      {patient.bed !== null && (
                        <span className="text-[0.88rem] text-ink-3">
                          {" "}
                          · {patient.bed}
                        </span>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[0.78rem] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p>
                    <strong className="font-semibold">{dose.medication}</strong>{" "}
                    · {dose.dose} · {dose.route}
                  </p>
                  {dose.instructions !== null && (
                    <p className="text-[0.88rem] text-ink-2">
                      {dose.instructions}
                    </p>
                  )}
                  {a !== null ? (
                    <AdministrationLine
                      administration={a}
                      onCorrect={
                        r.canRecord && a.status === "administered"
                          ? () =>
                              setDialog({
                                kind: "correct",
                                patient,
                                label: `${dose.medication} · ${dose.scheduledTime}`,
                                administration: a,
                                scheduledAt: dose.scheduledAt,
                              })
                          : undefined
                      }
                    />
                  ) : (
                    r.canRecord && (
                      <DoseActions
                        round={r}
                        patient={patient}
                        dose={dose}
                        state={state}
                        onDone={done}
                        onDialog={setDialog}
                      />
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {withPrn.length > 0 && (
        <section aria-label="A demanda" className="flex flex-col gap-3">
          <h2 className="text-[1.1rem] font-semibold">A demanda</h2>
          {withPrn.flatMap((patient) =>
            patient.prn.map((prn) => (
              <div
                key={prn.orderId}
                className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
              >
                <p>
                  <span className="font-semibold">{patient.patientName}</span>
                  {patient.bed !== null && (
                    <span className="text-[0.88rem] text-ink-3">
                      {" "}
                      · {patient.bed}
                    </span>
                  )}
                </p>
                <p>
                  <strong className="font-semibold">{prn.medication}</strong> ·{" "}
                  {prn.dose} · {prn.route}
                </p>
                <p className="text-[0.88rem] text-ink-2">{prn.indication}</p>
                {prn.given.map((g) => (
                  <AdministrationLine
                    key={g.id}
                    administration={g}
                    onCorrect={
                      r.canRecord
                        ? () =>
                            setDialog({
                              kind: "correct",
                              patient,
                              label: prn.medication,
                              administration: g,
                              scheduledAt: null,
                            })
                        : undefined
                    }
                  />
                ))}
                {r.canRecord && (
                  <button
                    type="button"
                    onClick={() => setDialog({ kind: "prn", patient, prn })}
                    className={secondaryButtonClass}
                  >
                    Registrar una toma
                  </button>
                )}
              </div>
            )),
          )}
        </section>
      )}

      <Modal
        title={
          dialog === null
            ? ""
            : dialog.kind === "notGiven"
              ? `No administrada · ${dialog.patient.patientName}`
              : dialog.kind === "correct"
                ? `Corregir hora · ${dialog.patient.patientName}`
                : `Hora de administración · ${dialog.patient.patientName}`
        }
        open={dialog !== null}
        onClose={() => setDialog(null)}
      >
        {dialog?.kind === "time" && (
          <TimeForm
            round={r}
            label={`${dialog.dose.medication} · ${dialog.dose.scheduledTime}`}
            scheduledAt={dialog.dose.scheduledAt}
            submitLabel="Registrar"
            onSubmit={(at) =>
              recordAdministration(current.id, {
                orderId: dialog.dose.orderId,
                status: "administered",
                scheduledDate: r.date,
                scheduledTime: dialog.dose.scheduledTime,
                administeredAt: at,
              })
            }
            onDone={() =>
              done(
                `Registraste ${dialog.dose.medication} de ${dialog.patient.patientName}.`,
              )
            }
          />
        )}
        {dialog?.kind === "prn" && (
          <TimeForm
            round={r}
            label={`${dialog.prn.medication} · ${dialog.prn.indication}`}
            scheduledAt={null}
            submitLabel="Registrar"
            onSubmit={(at) =>
              recordAdministration(current.id, {
                orderId: dialog.prn.orderId,
                status: "administered",
                administeredAt: at,
              })
            }
            onDone={() =>
              done(
                `Registraste ${dialog.prn.medication} de ${dialog.patient.patientName}.`,
              )
            }
          />
        )}
        {dialog?.kind === "correct" && (
          <TimeForm
            round={r}
            label={dialog.label}
            scheduledAt={dialog.scheduledAt}
            initial={dialog.administration.administeredAt ?? undefined}
            withReason
            submitLabel="Guardar la corrección"
            onSubmit={(at, reason) =>
              correctAdministrationTime(
                current.id,
                dialog.administration.id,
                at,
                reason,
              )
            }
            onDone={() =>
              done("Corregiste la hora. El registro anterior queda a la vista.")
            }
          />
        )}
        {dialog?.kind === "notGiven" && (
          <NotGivenForm
            date={r.date}
            dose={dialog.dose}
            onDone={() =>
              done(
                `Registraste que no se administró ${dialog.dose.medication} a ${dialog.patient.patientName}.`,
              )
            }
          />
        )}
      </Modal>
    </section>
  );
}

function DoseActions({
  round,
  patient,
  dose,
  state,
  onDone,
  onDialog,
}: {
  round: Round;
  patient: RoundPatient;
  dose: RoundDose;
  state: string;
  onDone: (m: string) => void;
  onDialog: (d: Dialog) => void;
}) {
  const { current } = useInstitution();
  const mutation = useMutation({
    mutationFn: () =>
      recordAdministration(current.id, {
        orderId: dose.orderId,
        status: "administered",
        scheduledDate: round.date,
        scheduledTime: dose.scheduledTime,
      }),
    onSuccess: () =>
      onDone(`Registraste ${dose.medication} de ${patient.patientName}.`),
  });
  if (state === "too_early") {
    return (
      <button
        type="button"
        disabled
        className={`${secondaryButtonClass} h-11 opacity-60`}
      >
        Desde las {opensAt(dose.scheduledAt, round.earlyMinutes)}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {state === "late" ? (
          <button
            type="button"
            onClick={() => onDialog({ kind: "time", patient, dose })}
            className={primaryButtonClass}
          >
            Administrada…
          </button>
        ) : (
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
            className={primaryButtonClass}
          >
            {mutation.isPending ? "Registrando…" : "Administrada"}
          </button>
        )}
        <button
          type="button"
          onClick={() => onDialog({ kind: "notGiven", patient, dose })}
          className={`${secondaryButtonClass} h-11`}
        >
          No administrada
        </button>
      </div>
      {state !== "late" && (
        <button
          type="button"
          onClick={() => onDialog({ kind: "time", patient, dose })}
          className={`${tertiaryButtonClass} self-start`}
        >
          Otra hora
        </button>
      )}
      {mutation.isError && (
        <Notice tone="danger">{mutation.error.message}</Notice>
      )}
    </div>
  );
}

function AdministrationLine({
  administration,
  onCorrect,
}: {
  administration: Administration;
  onCorrect?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-col gap-1 text-[0.9rem]">
      <p>
        {administrationLabel(administration)}
        {administration.recordedBy !== null && (
          <span className="text-ink-3"> · {administration.recordedBy}</span>
        )}
      </p>
      {administration.correctionReason !== null && (
        <p className="text-[0.84rem] text-ink-2">
          Corregida: {administration.correctionReason}
        </p>
      )}
      {administration.history.map((h) => (
        <p
          key={h.recordedAt}
          className="text-[0.84rem] text-ink-3 line-through"
        >
          {h.administeredAt === null
            ? ""
            : `Administrada ${mendozaDateTime(h.administeredAt).time}`}{" "}
          · registrada {mendozaDateTime(h.recordedAt).time}
          {h.recordedBy !== null && ` · ${h.recordedBy}`}
        </p>
      ))}
      {onCorrect !== undefined && (
        <button
          type="button"
          onClick={onCorrect}
          className={`${tertiaryButtonClass} self-start`}
        >
          Corregir hora
        </button>
      )}
    </div>
  );
}

function TimeForm({
  round,
  label,
  scheduledAt,
  initial,
  withReason = false,
  submitLabel,
  onSubmit,
  onDone,
}: {
  round: Round;
  label: string;
  scheduledAt: string | null;
  initial?: string | undefined;
  withReason?: boolean;
  submitLabel: string;
  onSubmit: (at: string, reason: string) => Promise<void>;
  onDone: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [time, setTime] = useState(
    () => mendozaDateTime(initial ?? new Date().toISOString()).time,
  );
  const [reason, setReason] = useState("");
  const instant = resolveTime(time, scheduledAt ?? now.toISOString());
  const timeError =
    instant === null
      ? "Elegí una hora."
      : administeredTimeError(instant, now, scheduledAt, round.backdateMinutes);
  const invalid = timeError !== null || (withReason && reason.trim() === "");
  const mutation = useMutation({
    mutationFn: () => onSubmit(instant ?? "", reason),
    onSuccess: onDone,
  });
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) mutation.mutate();
      }}
    >
      <p>{label}</p>
      <FormField
        id="administeredAt"
        label="Hora en que se administró"
        error={timeError ?? undefined}
        inputProps={{
          type: "time",
          value: time,
          onChange: (e) => {
            setNow(new Date());
            setTime(e.target.value);
          },
        }}
      />
      {withReason && (
        <FormField
          id="correctionReason"
          label="Motivo de la corrección"
          inputProps={{
            value: reason,
            onChange: (e) => setReason(e.target.value),
          }}
        />
      )}
      {mutation.isError && (
        <Notice tone="danger">{mutation.error.message}</Notice>
      )}
      <button
        type="submit"
        disabled={invalid || mutation.isPending}
        className={primaryButtonClass}
      >
        {mutation.isPending ? "Guardando…" : submitLabel}
      </button>
    </form>
  );
}

function NotGivenForm({
  date,
  dose,
  onDone,
}: {
  date: string;
  dose: RoundDose;
  onDone: () => void;
}) {
  const { current } = useInstitution();
  const [reasonCode, setReasonCode] = useState("");
  const [note, setNote] = useState("");
  const invalid =
    reasonCode === "" || (reasonCode === "other" && note.trim() === "");
  const mutation = useMutation({
    mutationFn: () =>
      recordAdministration(current.id, {
        orderId: dose.orderId,
        status: "not_administered",
        scheduledDate: date,
        scheduledTime: dose.scheduledTime,
        reasonCode,
        reasonNote: note,
      }),
    onSuccess: onDone,
  });
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) mutation.mutate();
      }}
    >
      <p>
        {dose.medication} · {dose.scheduledTime}
      </p>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="notGivenReason"
          className="text-[0.84rem] font-semibold"
        >
          Motivo
        </label>
        <select
          id="notGivenReason"
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value)}
          className={selectClass}
        >
          <option value="">Elegí el motivo</option>
          {notGivenReasons.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <FormField
        id="notGivenNote"
        label={reasonCode === "other" ? "Detalle" : "Detalle (opcional)"}
        inputProps={{ value: note, onChange: (e) => setNote(e.target.value) }}
      />
      {mutation.isError && (
        <Notice tone="danger">{mutation.error.message}</Notice>
      )}
      <button
        type="submit"
        disabled={invalid || mutation.isPending}
        className={primaryButtonClass}
      >
        {mutation.isPending ? "Guardando…" : "Registrar"}
      </button>
    </form>
  );
}
