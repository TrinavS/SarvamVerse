/**
 * A proxy on this computer that the browser must go through for websites chosen by strangers.
 * It resolves each name once and connects to that very address, so redirects, WebSockets
 * and DNS changes can't lead to a private network.
 */
import { lookup } from "node:dns/promises";
import { createServer, request as httpRequest } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { isBlockedHostname, isPrivateAddress } from "./netguard.ts";

async function vet(hostname: string, port: number): Promise<string | null> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if ((port !== 80 && port !== 443) || isBlockedHostname(host)) return null;
  const found = await lookup(host, { all: true, verbatim: true }).catch(() => []);
  return found.length && found.every(({ address }) => !isPrivateAddress(address)) ? found[0]!.address : null;
}

async function start(): Promise<string> {
  const proxy = createServer(async (request, response) => {
    const url = URL.parse(request.url ?? "");
    const port = Number(url?.port || 80);
    const address = url?.protocol === "http:" ? await vet(url.hostname, port) : null;
    if (!url || !address) return void response.writeHead(403).end();
    const onward = httpRequest({ host: address, port, method: request.method, path: url.pathname + url.search, headers: request.headers }, (reply) => {
      response.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(response);
    });
    onward.on("error", () => response.destroy());
    response.on("close", () => onward.destroy());
    request.pipe(onward);
  });
  proxy.on("connect", async (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    const url = URL.parse(`http://${request.url}`);
    const port = Number(url?.port || 80);
    const address = url ? await vet(url.hostname, port) : null;
    if (!address) return void socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    const onward = connect(port, address, () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      onward.write(head);
      socket.pipe(onward).pipe(socket);
    });
    onward.on("error", () => socket.destroy());
    socket.on("close", () => onward.destroy());
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  proxy.unref();
  return `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
}

let running: Promise<string> | null = null;
export const egressProxy = (): Promise<string> => (running ??= start());
