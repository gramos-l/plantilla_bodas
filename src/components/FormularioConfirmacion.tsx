import { useState, type FormEvent } from "react";
import type { FormField } from "../lib/rsvpForm";

interface Props {
  /** Preguntas en orden, tal como se configuran en /admin/formulario. */
  fields: FormField[];
  guestLabel: string;
  submitLabel: string;
  successText: string;
  errorText: string;
}

type Status = "idle" | "submitting" | "success" | "error";

export default function FormularioConfirmacion({ fields, guestLabel, submitLabel, successText, errorText }: Props) {
  const [status, setStatus] = useState<Status>("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    // Campo trampa para bots: una persona nunca lo ve ni lo rellena.
    if (data.get("company")) {
      setStatus("success");
      return;
    }

    setStatus("submitting");

    // Las respuestas van por número de hueco: { "1": "Ana López", "2": "yes", ... }.
    const answers = Object.fromEntries(fields.map((field) => [field.slot, data.get(`slot-${field.slot}`)]));

    try {
      const response = await fetch("/api/rsvp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!response.ok) throw new Error("request_failed");
      setStatus("success");
      form.reset();
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <p className="text-center text-ink px-6 py-8" role="status">
        {successText}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-7">
      <div
        aria-hidden="true"
        style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }}
      >
        <label htmlFor="company">Company</label>
        <input type="text" id="company" name="company" tabIndex={-1} autoComplete="off" />
      </div>

      <p className="rsvp-label opacity-70">{guestLabel}</p>

      {fields.map((field) => {
        const name = `slot-${field.slot}`;
        const label = field.label;
        const placeholder = field.placeholder || undefined;

        // Opciones con aspecto de botón-pastilla. Por debajo son radios de verdad
        // (ocultos a la vista, no al lector de pantalla): funcionan con teclado y
        // el navegador valida que se elija uno si la pregunta es obligatoria.
        if (field.type === "choice") {
          return (
            <fieldset key={field.slot} className="rsvp-field">
              <legend className="rsvp-label mb-3">{label}</legend>
              <div className="flex flex-col gap-2.5">
                {field.options.map((option, i) => (
                  <label key={option.value} className="rsvp-pill">
                    <input type="radio" name={name} value={option.value} required={field.required && i === 0} className="sr-only" />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        }

        return (
          <label key={field.slot} className="rsvp-field">
            <span className="rsvp-label">{label}</span>
            {field.type === "textarea" ? (
              <textarea name={name} rows={3} required={field.required} placeholder={placeholder} className="rsvp-input" />
            ) : (
              <input
                type="text"
                name={name}
                required={field.required}
                placeholder={placeholder}
                autoComplete={field.slot === 1 ? "name" : undefined}
                className="rsvp-input"
              />
            )}
          </label>
        );
      })}

      {status === "error" && (
        <p className="text-sm text-accent" role="alert">
          {errorText}
        </p>
      )}

      <button type="submit" disabled={status === "submitting"} className="rsvp-submit">
        {submitLabel}
      </button>
    </form>
  );
}
