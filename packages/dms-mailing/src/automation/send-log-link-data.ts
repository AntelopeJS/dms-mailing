import type { DataNodeType } from "@antelopejs/interface-dms-automation";
import {
  SEND_LOG_VIEWS,
  type SendLogView,
  sendLogLink,
} from "../services/notify";
import { MAX_SEND_ID_LENGTH, STRING } from "./action-input";
import { nodeTexts, titledProperties } from "./texts";

export type SendLogLinkInput = { sendId: string; view?: string };

export type SendLogLinkOutput = { link: string };

const SEND_LOG_LINK_DATA_ID = "mailing.send-log-link";
const texts = nodeTexts("data", SEND_LOG_LINK_DATA_ID);

const isSendLogView = (value: string): value is SendLogView =>
  SEND_LOG_VIEWS.some((view) => view === value);

function viewOf(view: string | undefined): SendLogView {
  if (!view) return "all";
  if (isSendLogView(view)) return view;
  throw new Error(`${SEND_LOG_LINK_DATA_ID}: unknown view "${view}"`);
}

export const sendLogLinkData: DataNodeType<
  SendLogLinkInput,
  SendLogLinkOutput
> = {
  id: SEND_LOG_LINK_DATA_ID,
  category: "helper",
  name: texts.name,
  description: texts.description,
  icon: "i-ph-link",
  inputSchema: {
    type: "object",
    properties: titledProperties(
      {
        sendId: { ...STRING, maxLength: MAX_SEND_ID_LENGTH },
        view: {
          ...STRING,
          enum: [...SEND_LOG_VIEWS],
          default: "all",
        },
      },
      texts.hint,
    ),
    required: ["sendId"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({ link: STRING }, texts.output),
  },
  evaluate(input) {
    return { link: sendLogLink(input.sendId, viewOf(input.view)) };
  },
};
