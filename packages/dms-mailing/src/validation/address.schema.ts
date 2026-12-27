import { z } from "zod";
import { SINGLE_ADDRESS } from "../mailboxes";

/** One address a send may go to: trimmed, then checked as the send checks it. */
export const addressSchema = z
  .string()
  .trim()
  .email({ pattern: SINGLE_ADDRESS });
