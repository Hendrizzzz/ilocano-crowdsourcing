import { ValidationForm, type ValidationFormProps } from "@/app/validate/[batchId]/validation-form";
import { effortKind, type EffortKind } from "@/lib/validation/effort";
import type { ValidationResponseInput } from "@/schemas/validation";
import type { AllocatedEntry } from "@/schemas/batch";

/**
 * The judgment form for one entry, handed the entry's own original sentence for the correction
 * rule (prefill, and Next disabled until the text differs). It is a separate module so the session
 * runner, which imports the copy catalog, never touches the sentence: the instruction is research
 * data and must reach the screen exactly as stored, with no path through the catalog.
 */
export function EntryForm({
  entry,
  onValidSubmit,
  ...rest
}: Omit<ValidationFormProps, "datasetEntryId" | "originalSentence" | "onValidSubmit"> & {
  readonly entry: AllocatedEntry;
  readonly onValidSubmit: (payload: ValidationResponseInput, effort: EffortKind | null) => void;
}) {
  return (
    <ValidationForm
      {...rest}
      datasetEntryId={entry.id}
      originalSentence={entry.instruction}
      onValidSubmit={(payload) => onValidSubmit(payload, effortKind(payload, entry.instruction))}
    />
  );
}
