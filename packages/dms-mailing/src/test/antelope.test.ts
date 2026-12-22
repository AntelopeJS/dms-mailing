import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@antelopejs/interface-core/config";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { SHARED_MODULE_SOURCES } from "./antelope-modules";
import { isText } from "../validation/guards";
import {
  keepMail,
  MAIL_FOLDER_VARIABLE,
  type MailEnvelope,
  SMTP_DOWN_VARIABLE,
} from "./helpers/mail-store";
import { SETUP_TOKEN } from "./helpers/setup-token";

const API_PORT = 5019;
const JWT_SECRET = "test-jwt-secret-of-at-least-32-bytes";
const HTML_RENDER_SECRET = "test-html-render-secret";
const MONGO_BINARY_VERSION = "8.0.8";
const SMTP_HOST = "127.0.0.1";
const EPHEMERAL_PORT = 0;
const TEST_SENDER = "verify@dms-mailing.local";
const SMTP_RESPONSES = new Map([
  ["EHLO", "250-dms-mailing.test\r\n250 PIPELINING\r\n"],
  ["HELO", "250 dms-mailing.test\r\n"],
  ["MAIL", "250 OK\r\n"],
  ["RCPT", "250 OK\r\n"],
  ["DATA", "354 End data with <CR><LF>.<CR><LF>\r\n"],
  ["RSET", "250 OK\r\n"],
  ["NOOP", "250 OK\r\n"],
  ["QUIT", "221 Bye\r\n"],
]);

const SMTP_UNAVAILABLE = "421 dms-mailing.test Service not available\r\n";

interface SmtpConnectionState {
  pending: string;
  isReadingData: boolean;
  envelope: MailEnvelope;
  data: string[];
}

let mongod: MongoMemoryReplSet;
let storageDir: string;
let mailDir: string;
let smtpServer: Server;

function isSmtpDown(): boolean {
  return process.env[SMTP_DOWN_VARIABLE] === "1";
}

function argumentOf(line: string): string {
  return line.slice(line.indexOf(":") + 1).trim();
}

function readDataLine(
  socket: Socket,
  state: SmtpConnectionState,
  line: string,
): void {
  if (line !== ".") {
    state.data.push(line.startsWith("..") ? line.slice(1) : line);
    return;
  }
  keepMail(mailDir, state.envelope, state.data.join("\r\n"));
  state.isReadingData = false;
  state.data = [];
  socket.write("250 Queued\r\n");
}

function processSmtpLine(
  socket: Socket,
  state: SmtpConnectionState,
  line: string,
): void {
  if (state.isReadingData) return readDataLine(socket, state, line);
  const command = line.split(" ", 1)[0]?.toUpperCase() ?? "";
  if (isSmtpDown() && command !== "QUIT") {
    socket.end(SMTP_UNAVAILABLE);
    return;
  }
  if (command === "MAIL") state.envelope = { from: argumentOf(line), to: [] };
  if (command === "RCPT") state.envelope.to.push(argumentOf(line));
  state.isReadingData = command === "DATA";
  const response = SMTP_RESPONSES.get(command) ?? "250 OK\r\n";
  if (command === "QUIT") socket.end(response);
  else socket.write(response);
}

function createSmtpFixture(): Server {
  return createServer((socket) => {
    const state: SmtpConnectionState = {
      pending: "",
      isReadingData: false,
      envelope: { from: "", to: [] },
      data: [],
    };
    socket.setEncoding("utf8");
    if (isSmtpDown()) {
      socket.end(SMTP_UNAVAILABLE);
      return;
    }
    socket.write("220 dms-mailing.test ESMTP\r\n");
    socket.on("data", (chunk) => {
      state.pending += chunk;
      const lines = state.pending.split(/\r?\n/);
      state.pending = lines.pop() ?? "";
      for (const line of lines) processSmtpLine(socket, state, line);
    });
  });
}

async function startSmtpFixture(): Promise<number> {
  smtpServer = createSmtpFixture();
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    smtpServer.once("error", onError);
    smtpServer.listen(EPHEMERAL_PORT, SMTP_HOST, () => {
      smtpServer.off("error", onError);
      resolve();
    });
  });
  const address = smtpServer.address();
  if (!address || isText(address)) throw new Error("Invalid SMTP address");
  return address.port;
}

function stopSmtpFixture(): Promise<void> {
  if (!smtpServer) return Promise.resolve();
  return new Promise((resolve, reject) => {
    smtpServer.close((error) => (error ? reject(error) : resolve()));
  });
}

export default defineConfig({
  name: "dms-mailing-test",
  cacheFolder: ".antelope/cache",
  logging: {
    channelFilter: {
      "*": "warn",
    },
  },
  modules: {
    local: {
      source: {
        type: "local",
        path: ".",
        /**
         * CI builds the module once before the run and sets DMS_PREBUILT, so
         * the harness does not build it a second time.
         */
        installCommand: process.env.DMS_PREBUILT ? [] : ["pnpm build"],
      },
      config: { useHtmlRender: false },
    },
    dms: {
      source: SHARED_MODULE_SOURCES.dms,
      config: {
        apiBaseUrl: `http://127.0.0.1:${API_PORT}`,
        /**
         * No frontend server runs here: the dashboard URL is the API, whose
         * paths the front proxy serves unchanged.
         */
        clientBaseUrl: `http://127.0.0.1:${API_PORT}`,
        auth: {
          jwtSecret: JWT_SECRET,
        },
        /**
         * Outside development, which the test run is not, dms 0.10 refuses to
         * start without a render secret of its own.
         */
        htmlRender: {
          serviceSecret: HTML_RENDER_SECRET,
        },
      },
    },
    mongodb: {
      source: SHARED_MODULE_SOURCES.mongodb,
    },
    "event-store-database": {
      source: SHARED_MODULE_SOURCES["event-store-database"],
    },
    "auth-jwt": {
      source: SHARED_MODULE_SOURCES["auth-jwt"],
      config: {
        secret: JWT_SECRET,
      },
    },
    api: {
      source: SHARED_MODULE_SOURCES.api,
      config: {
        servers: [{ protocol: "http", host: "127.0.0.1", port: API_PORT }],
        /** Required outside development, which the test run is not. */
        publicBaseUrl: `http://127.0.0.1:${API_PORT}`,
      },
    },
    "file-storage-local": {
      source: SHARED_MODULE_SOURCES["file-storage-local"],
    },
    "dms-automation": {
      source: SHARED_MODULE_SOURCES["dms-automation"],
    },
    nodemailer: {
      source: SHARED_MODULE_SOURCES.nodemailer,
      config: {
        host: SMTP_HOST,
        port: EPHEMERAL_PORT,
        secure: false,
        defaults: { from: TEST_SENDER },
      },
    },
  },
  test: {
    folder: process.env.DMS_MAILING_TEST_DIR ?? "dist/test",
    async setup() {
      mailDir = await mkdtemp(join(tmpdir(), "dms-mailing-test-mail-"));
      process.env[MAIL_FOLDER_VARIABLE] = mailDir;
      const smtpPort = await startSmtpFixture();
      mongod = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: { version: MONGO_BINARY_VERSION },
      });
      storageDir = await mkdtemp(join(tmpdir(), "dms-mailing-test-storage-"));

      const mongoUrl = mongod.getUri();
      process.env.TEST_MONGO_URL = mongoUrl;
      process.env.TEST_API_BASE_URL = `http://127.0.0.1:${API_PORT}`;
      process.env.TEST_JWT_SECRET = JWT_SECRET;
      process.env.DMS_SETUP_TOKEN = SETUP_TOKEN;

      return {
        modules: {
          mongodb: {
            config: { url: mongoUrl, database: "dms-mailing-test" },
          },
          "file-storage-local": {
            config: {
              storagePath: storageDir,
              baseUrl: `http://127.0.0.1:${API_PORT}`,
              defaultVisibility: "private",
            },
          },
          nodemailer: {
            config: { port: smtpPort },
          },
        },
      };
    },
    async cleanup() {
      try {
        await Promise.all([
          mongod ? mongod.stop() : Promise.resolve(),
          stopSmtpFixture(),
        ]);
      } finally {
        await Promise.all(
          [storageDir, mailDir]
            .filter(Boolean)
            .map((dir) => rm(dir, { recursive: true, force: true })),
        );
      }
    },
  },
});
