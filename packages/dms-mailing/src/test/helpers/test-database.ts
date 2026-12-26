import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { SHARED_MODULE_SOURCES } from "../antelope-modules";

const MONGO_BINARY_VERSION = "8.0.8";
const POSTGRES_IMAGE = "postgres:18-alpine";

/** A database server a test run started for itself. */
export interface StartedDatabase {
  /** What its module needs to reach it. */
  config: { url: string; database?: string };
  stop(): Promise<void>;
}

const DATABASES = {
  mongodb: {
    source: SHARED_MODULE_SOURCES.mongodb,
    async start(): Promise<StartedDatabase> {
      const server = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: { version: MONGO_BINARY_VERSION },
      });
      return {
        config: { url: server.getUri(), database: "dms-mailing-test" },
        async stop() {
          await server.stop();
        },
      };
    },
  },
  postgres: {
    source: { type: "local", path: "node_modules/@antelopejs/postgres" },
    async start(): Promise<StartedDatabase> {
      const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
      return {
        config: { url: container.getConnectionUri() },
        async stop() {
          await container.stop();
        },
      };
    },
  },
} as const;

function isDatabase(name: string): name is keyof typeof DATABASES {
  return Object.hasOwn(DATABASES, name);
}

function chosenDatabase() {
  const { DMS_MAILING_TEST_DATABASE: name = "mongodb" } = process.env;
  if (isDatabase(name)) return DATABASES[name];
  throw new Error(`No test runs on the database ${name}`);
}

/** The database the backend suite runs on, `DMS_MAILING_TEST_DATABASE` or MongoDB. */
export const testDatabase = chosenDatabase();
