/** The DynamoDB source: Scan only, one page per call. */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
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
