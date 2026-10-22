import { z } from "zod";
import { MAX_RESEARCH_TEXT_CHARACTERS } from "@/lib/security/limits";

import { normalizeResearchText } from "@/lib/domain/text";
import {
  isCorrectionRequired,
  type CoverageResponseShape,
  type ValidationEvaluation,
} from "@/lib/domain/validation-response";

import { datasetEntryIdSchema } from "./dataset";
import { anonymousValidatorIdSchema } from "./validator";

export const EVALUATION_CHOICES = [
  {
    value: "correct_natural",
    label: "Correct and natural",
  },
  {
    value: "correct_unnatural",
    label: "Correct but sounds unnatural",
  },
  {
    value: "incorrect",
    label: "Incorrect",
  },
  {
    value: "cannot_evaluate",
    label: "Cannot confidently evaluate",
  },
] as const satisfies ReadonlyArray<{ value: string; label: string }>;

export const evaluationSchema = z.enum(
  EVALUATION_CHOICES.map((choice) => choice.value) as [
    (typeof EVALUATION_CHOICES)[number]["value"],
    ...(typeof EVALUATION_CHOICES)[number]["value"][],
  ],
);

export type Evaluation = z.infer<typeof evaluationSchema>;

export const TRANSLATION_FIELD_LABELS = {
  english: {
    label: "English translation",
    description: "Translate the validated Ilocano sentence into English.",
  },
  filipino: {
    label: "Filipino translation",
    description: "Translate the validated Ilocano sentence into Filipino.",
  },
} as const;

const nonBlankResearchTextFieldSchema = z
  .string()
  .refine((value) => value.trim().length > 0, "This field must not be blank.")
  .transform((value) => normalizeResearchText(value));

const validationResponseInputFields = {
  evaluation: evaluationSchema,
  correctedInstruction: nonBlankResearchTextFieldSchema.nullable().optional(),
  englishTranslation: nonBlankResearchTextFieldSchema.nullable().optional(),
  filipinoTranslation: nonBlankResearchTextFieldSchema.nullable().optional(),
};

type ValidationResponseInputValues = z.infer<z.ZodObject<typeof validationResponseInputFields>>;

type AddIssueCapableContext = Pick<z.RefinementCtx, "addIssue">;

export const validationResponseIdSchema = z.string().trim().min(1, "id must not be empty");

export const validationBatchIdSchema = z.string().trim().min(1, "batchId must not be empty");

function applyValidationIntegrityRules(
  value: ValidationResponseInputValues,
  ctx: AddIssueCapableContext,
): void {
  const { evaluation, correctedInstruction } = value;
  // Nullish states are one state: `null` (SQL NULL read back) and `undefined` (key omitted) both
  // mean "not supplied". A blank string never reaches this function — the field schema refuses
  // it first — so presence here is presence of usable content. A stored row and a fresh payload
  // therefore face the same rule, and an explicit `null` from a client is a skip, not a defect.
  const hasCorrectionField = correctedInstruction != null;
  if (evaluation === "cannot_evaluate") {
    for (const field of ["englishTranslation", "filipinoTranslation"] as const) {
      if (value[field] != null)
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Cannot-evaluate responses cannot carry translations.",
        });
    }
  }

  if (isCorrectionRequired(evaluation)) {
    if (!hasCorrectionField) {
      ctx.addIssue({
        code: "custom",
        path: ["correctedInstruction"],
        message: "A corrected Ilocano version is required for this evaluation.",
      });
    }
  } else if (hasCorrectionField) {
    ctx.addIssue({
      code: "custom",
      path: ["correctedInstruction"],
      message: `A corrected Ilocano version is not accepted for the "${evaluation}" evaluation.`,
    });
  }
}

export const validationResponseInputSchema = z
  .strictObject({
    ...validationResponseInputFields,
    correctedInstruction: z
      .string()
      .max(MAX_RESEARCH_TEXT_CHARACTERS)
      .pipe(nonBlankResearchTextFieldSchema)
      .nullable()
      .optional(),
    englishTranslation: z
      .string()
      .max(MAX_RESEARCH_TEXT_CHARACTERS)
      .pipe(nonBlankResearchTextFieldSchema)
      .nullable()
      .optional(),
    filipinoTranslation: z
      .string()
      .max(MAX_RESEARCH_TEXT_CHARACTERS)
      .pipe(nonBlankResearchTextFieldSchema)
      .nullable()
      .optional(),
  })
  .superRefine(applyValidationIntegrityRules);

export const validationResponseSchema = z
  .strictObject({
    ...validationResponseInputFields,
    id: validationResponseIdSchema,
    validatorId: anonymousValidatorIdSchema,
    datasetEntryId: datasetEntryIdSchema,
    batchId: validationBatchIdSchema,
    createdAt: z
      .string()
      .trim()
      .min(1, "createdAt must not be empty")
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        "createdAt must be an ISO 8601 datetime",
      ),
    updatedAt: z
      .string()
      .trim()
      .min(1, "updatedAt must not be empty")
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        "updatedAt must be an ISO 8601 datetime",
      ),
  })
  .superRefine(applyValidationIntegrityRules);

export type ValidationResponseInput = z.infer<typeof validationResponseInputSchema>;
export type ValidationResponse = z.infer<typeof validationResponseSchema>;

export type EvaluationVocabularyIsInSync = [ValidationEvaluation] extends [Evaluation]
  ? [Evaluation] extends [ValidationEvaluation]
    ? true
    : never
  : never;

export type QualifyingShapeIsInSync = [
  Exclude<keyof CoverageResponseShape, keyof ValidationResponseInput>,
] extends [never]
  ? true
  : never;
