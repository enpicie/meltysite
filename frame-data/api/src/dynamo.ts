/**
 * The DynamoDB sources: frame data is a Scan only, one page per call; Current Codle's tally is
 * one UpdateItem per send and one GetItem per read, on the game's own table.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { TallyStore } from "./current-codle-stats.ts";
import { KEY } from "./current-codle-stats.ts";
import type { ScanFn } from "./items.ts";

export interface DynamoSourceOptions {
  tableName: string;
  region: string;
  /** For tests: a client stand-in. Defaults to a real document client. */
  client?: Pick<DynamoDBDocumentClient, "send">;
}

/**
 * Eventually consistent reads (half the read units of ConsistentRead): a page
 * that is cached for minutes anyway gains nothing from strong consistency.
 */
export function dynamoScan(options: DynamoSourceOptions): ScanFn {
  const client = options.client ?? DynamoDBDocumentClient.from(new DynamoDBClient({ region: options.region }));
  return async (startKey) => {
    const page = await client.send(new ScanCommand({ TableName: options.tableName, ExclusiveStartKey: startKey }));
    return { items: page.Items ?? [], lastKey: page.LastEvaluatedKey };
  };
}

/**
 * Current Codle's stats table. A send is one UpdateItem whose ADD creates the row and any missing
 * counter at 0 and adds 1, applied whole, so two players finishing together both count; it
 * returns the whole row (ALL_NEW). The counter names go in as expression attribute names, never
 * into the expression text. An empty table name fails every call, which the handler answers 500.
 */
export function dynamoTally(options: DynamoSourceOptions): TallyStore {
  const client = options.client ?? DynamoDBDocumentClient.from(new DynamoDBClient({ region: options.region }));
  const table = (): string => {
    if (!options.tableName) throw new Error("CURRENT_CODLE_STATS_TABLE is not set");
    return options.tableName;
  };
  return {
    async add(puzzle, counters) {
      const names = Object.fromEntries(counters.map((name, i) => [`#c${i}`, name]));
      const result = await client.send(
        new UpdateCommand({
          TableName: table(),
          Key: { [KEY]: puzzle },
          UpdateExpression: `ADD ${Object.keys(names).map((alias) => `${alias} :one`).join(", ")}`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: { ":one": 1 },
          ReturnValues: "ALL_NEW",
        }),
      );
      return result.Attributes;
    },
    async get(puzzle) {
      const result = await client.send(new GetCommand({ TableName: table(), Key: { [KEY]: puzzle } }));
      return result.Item;
    },
  };
}
