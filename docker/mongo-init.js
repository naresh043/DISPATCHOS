// Initializes a single-node MongoDB Replica Set (rs0) for local ACID transactions.
// Idempotent: safe to run on every container boot.

try {
  const status = rs.status();
  if (status.ok === 1) {
    print("MongoDB replica set rs0 is already initialized.");
  }
} catch (err) {
  print("Initializing MongoDB replica set rs0...");
  rs.initiate({
    _id: "rs0",
    members: [{ _id: 0, host: "localhost:27017" }]
  });
  print("MongoDB replica set rs0 initialized successfully.");
}
