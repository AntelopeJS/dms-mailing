import { z } from "zod";
import { SEND_EVENT_TYPES } from "../types";

/** A send event's type: one of {@link SEND_EVENT_TYPES}. */
export const sendEventTypeSchema = z.enum(SEND_EVENT_TYPES);
