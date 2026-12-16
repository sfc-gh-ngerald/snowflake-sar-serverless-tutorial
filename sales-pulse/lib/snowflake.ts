// One Snowflake client per server process.
// Deployed: uses the token Snowflake mounts into the app (owner's rights).
// Local:    uses your default Snowflake CLI connection.
import { createSarClient, type SarClient } from "@snowflake/sar-sdk";
import { createConnectionOptions, fromDefault } from "@snowflake/sar-sdk/auth";
import { createConnectionManager } from "@snowflake/sar-sdk/connections";
import { createFetchClient } from "@snowflake/sar-sdk/http";
import { createQueryClient } from "@snowflake/sar-sdk/query";
import { createSecretsClient } from "@snowflake/sar-sdk/secrets";
import driver from "snowflake-sdk";

driver.configure({ logLevel: "ERROR" });

let client: SarClient | undefined;

export function snowflake(): SarClient {
  if (!client) {
    const connection = fromDefault();
    connection.clientStoreTemporaryCredential = true;
    const options = createConnectionOptions(connection);
    client = createSarClient({
      queryClient: createQueryClient(createConnectionManager(options, { driver })),
      fetchClient: createFetchClient(options),
      secretsClient: createSecretsClient(),
    });
  }
  return client;
}
