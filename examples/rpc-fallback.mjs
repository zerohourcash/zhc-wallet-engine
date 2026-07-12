import { ZhcRpcClient } from "../dist/index.js";

const client = new ZhcRpcClient({
  endpoints: ["https://rpc.zeroscan.st"],
});

try {
  const height = await client.call("getblockcount");
  console.log({ getblockcount: height });
} catch (error) {
  console.log({
    status: "offline-or-rpc-unavailable",
    error: error instanceof Error ? error.message : String(error),
  });
}
