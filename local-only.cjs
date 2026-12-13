// Applied to the server, collector and their Node workers by the local launcher.
const net = require("node:net");
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [options] = Array.isArray(args[0]) ? args[0] : net._normalizeArgs(args);
  if (
    !options.path &&
    !["127.0.0.1", "::1", "localhost"].includes(options.host || "localhost")
  ) {
    const error = new Error("External connections disabled in local mode");
    process.nextTick(() => this.destroy(error));
    return this;
  }
  return connect.apply(this, args);
};
