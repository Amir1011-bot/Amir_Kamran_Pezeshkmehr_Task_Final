import cors from "cors";
import express from "express";
import { MongoClient } from "mongodb";

let DATABASE_NAME = process.env.DATABASE_NAME || "finalassignment";

let api = express.Router();
let client;
let users;
let posts;

const DEFAULT_AVATAR_URL = "images/default.png";
const MONGO_URL = process.env.MONGO_URL || "mongodb://127.0.0.1:27017";

const hasKey = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const handleAsync = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const userProfile = (user) => ({
  id: user.id,
  name: user.name,
  avatarURL: user.avatarURL,
  following: user.following || []
});

const feedUser = (user) => ({
  id: user.id,
  name: user.name,
  avatarURL: user.avatarURL
});

const sendUserNotFound = (res, id) => {
  res.status(404).json({ error: `No user with ID ${id}` });
};

const initApi = async (app) => {
  app.set("json spaces", 2);

  client = new MongoClient(MONGO_URL);
  await client.connect();
  let db = client.db(DATABASE_NAME);
  users = db.collection("users");
  posts = db.collection("posts");

  app.use("/api", api);
};

export const closeApi = async () => {
  if (!client) return;
  await client.close();
  client = null;
  users = null;
  posts = null;
};

api.use(cors());
api.use(express.json());

api.get("/", (req, res) => {
  res.json({ message: "API is running" });
});

/*** Test routes ***/

api.get("/tests/get", (req, res) => {
  let value = req.query.value || null;
  res.json({ success: true, value });
});

api.post("/tests/post", (req, res) => {
  let value = req.body.value || null;
  res.json({ success: true, value });
});

api.get("/tests/error", (req, res) => {
  res.status(499).json({ error: "Test error" });
});

api.all("/tests/echo", (req, res) => {
  res.json({
    method: req.method,
    query: req.query,
    body: req.body
  });
});

/*** Generic Social Media API ***/

api.get("/users", handleAsync(async (req, res) => {
  let userDocs = await users.find(
    {},
    { projection: { _id: 0, id: 1 } }
  ).toArray();
  res.json({ users: userDocs.map((user) => user.id) });
}));

api.get("/users/:id", handleAsync(async (req, res) => {
  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  res.json(userProfile(user));
}));

api.post("/users", handleAsync(async (req, res) => {
  let body = req.body || {};
  if (typeof body.id !== "string" || body.id === "") {
    res.status(400).json({ error: "Request body must include a non-empty id" });
    return;
  }

  let existingUser = await users.findOne({ id: body.id });
  if (existingUser) {
    res.status(400).json({ error: `User with ID ${body.id} already exists` });
    return;
  }

  let user = {
    id: body.id,
    name: body.id,
    avatarURL: DEFAULT_AVATAR_URL,
    following: []
  };
  await users.insertOne(user);
  res.json(userProfile(user));
}));

api.patch("/users/:id", handleAsync(async (req, res) => {
  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  let body = req.body || {};
  let updates = {};
  if (hasKey(body, "name")) {
    updates.name = body.name === "" ? user.id : body.name;
  }
  if (hasKey(body, "avatarURL")) {
    updates.avatarURL = body.avatarURL === "" ?
      DEFAULT_AVATAR_URL :
      body.avatarURL;
  }

  if (Object.keys(updates).length > 0) {
    await users.updateOne({ id: user.id }, { $set: updates });
    user = { ...user, ...updates };
  }

  res.json(userProfile(user));
}));

api.get("/users/:id/feed", handleAsync(async (req, res) => {
  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  let feedIds = [user.id, ...(user.following || [])];
  let feedUsers = await users.find({ id: { $in: feedIds } }).toArray();
  let usersById = new Map(
    feedUsers.map((feedUserDoc) => [feedUserDoc.id, feedUserDoc])
  );
  let feedPosts = await posts.find({ userId: { $in: feedIds } }).toArray();

  feedPosts.sort((a, b) => b.time - a.time);
  res.json({
    posts: feedPosts
      .filter((post) => usersById.has(post.userId))
      .map((post) => ({
        user: feedUser(usersById.get(post.userId)),
        time: post.time,
        text: post.text
      }))
  });
}));

api.post("/users/:id/posts", handleAsync(async (req, res) => {
  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  let body = req.body || {};
  if (typeof body.text !== "string" || body.text === "") {
    res.status(400).json({ error: "Request body must include non-empty text" });
    return;
  }

  await posts.insertOne({
    userId: user.id,
    time: new Date(),
    text: body.text
  });
  res.json({ success: true });
}));

api.post("/users/:id/follow", handleAsync(async (req, res) => {
  let target = req.query.target;
  if (typeof target !== "string" || target === "") {
    res.status(400).json({
      error: "Query string must include a non-empty target"
    });
    return;
  }

  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  let targetUser = await users.findOne({ id: target });
  if (!targetUser) {
    sendUserNotFound(res, target);
    return;
  }

  if (user.id === target) {
    res.status(400).json({ error: "Users cannot follow themselves" });
    return;
  }

  if ((user.following || []).includes(target)) {
    res.status(400).json({ error: `${user.id} is already following ${target}` });
    return;
  }

  await users.updateOne({ id: user.id }, { $push: { following: target } });
  res.json({ success: true });
}));

api.delete("/users/:id/follow", handleAsync(async (req, res) => {
  let target = req.query.target;
  if (typeof target !== "string" || target === "") {
    res.status(400).json({
      error: "Query string must include a non-empty target"
    });
    return;
  }

  let user = await users.findOne({ id: req.params.id });
  if (!user) {
    sendUserNotFound(res, req.params.id);
    return;
  }

  if (!(user.following || []).includes(target)) {
    res.status(400).json({ error: `${user.id} is not following ${target}` });
    return;
  }

  await users.updateOne({ id: user.id }, { $pull: { following: target } });
  res.json({ success: true });
}));

/* Catch-all route to return a JSON error if endpoint not defined.
   Be sure to put all of your endpoints above this one, or they will not be called. */
api.all("/*", (req, res) => {
  res.status(404).json({
    error: `Endpoint not found: ${req.method} ${req.url}`
  });
});

api.use((err, req, res, next) => {
  void next;
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export default initApi;
