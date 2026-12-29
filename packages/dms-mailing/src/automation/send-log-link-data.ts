import type { DataNodeType } from "@antelopejs/interface-dms-automation";
import {
  SEND_LOG_VIEWS,
  type SendLogView,
  sendLogLink,
} from "../services/notify";
import { MAX_SEND_ID_LENGTH } from "./action-input";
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
    properties: titledProperties({
      sendId: {
        type: "string",
        maxLength: MAX_SEND_ID_LENGTH,
        description: texts.hint("sendId"),
      },
      view: {
        type: "string",
        enum: [...SEND_LOG_VIEWS],
        default: "all",
        description: texts.hint("view"),
      },
    }),
    required: ["sendId"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      link: {
        type: "string",
        description: texts.output("link"),
      },
    }),
  },
  evaluate(input) {
    return { link: sendLogLink(input.sendId, viewOf(input.view)) };
  },
};
