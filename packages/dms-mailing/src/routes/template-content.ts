import {
  type PlainRow,
  toPlainData,
} from "@antelopejs/interface-database-decorators";
import type { MailingTemplate } from "../db";
import type { TemplateChange } from "../engine";
import type { CategoryInLocale } from "../types";
import type {
  JsonObject,
  TemplateContent,
  VariableDefinition,
} from "@antelopejs/interface-dms-mailing";

export interface TemplateSender {
  name: string;
  email: string;
  replyTo: string;
}

/** Stored JSON strings of a template, which the answer carries parsed. */
type RawJsonField =
  | "json_content"
  | "json_draft"
  | "json_variables"
  | "json_variables_draft"
  | "json_test_data"
  | "json_published_version";

/** A template as the editor reads it: no stored JSON string, no `_internal`. */
export type TemplateInAnswer = Omit<PlainRow<MailingTemplate>, RawJsonField> &
  Partial<Record<RawJsonField, never>>;

/** A plain copy of `template` without its stored JSON strings. */
export function templateInAnswer(template: MailingTemplate): TemplateInAnswer {
  const {
    json_content: _content,
    json_draft: _draft,
    json_variables: _variables,
    json_variables_draft: _variablesDraft,
    json_test_data: _testData,
    json_published_version: _publishedVersion,
    ...answer
  } = toPlainData(template);
  return answer;
}

export interface TemplateContentResponse {
  /** The template, its name in the reader's language. */
  template: TemplateInAnswer;
  /** The content the editor works on: the draft, else the published one. */
  content: TemplateContent;
  /** What customers receive; `null` when the template was never published. */
  publishedContent: TemplateContent | null;
  hasDraft: boolean;
  /** Version customers receive; 0 when never published. */
  version: number;
  /** The draft revision a save or a publish must carry back. */
  revision: number;
  changes: TemplateChange[];
  /** The declarations the editor works on: the draft's, else the published. */
  variables: VariableDefinition[];
  /** Paths the working content references, across every locale. */
  detectedVariables: string[];
  /**
   * The contract callers send against: the published declarations and the
   * paths the published content references; `null` when never published.
   */
  publishedVariables: VariableDefinition[] | null;
  publishedDetectedVariables: string[] | null;
  testData: JsonObject;
  fallbackLocale: string;
  /** Whether a send without a required variable fails rather than goes out blank. */
  blockOnMissingVariables: boolean;
  categories: CategoryInLocale[];
  sender: TemplateSender;
}
