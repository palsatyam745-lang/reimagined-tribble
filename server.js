const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cors = require("cors");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const path = require("path");

app.use(express.json());
app.use(cors());

app.use(express.static(path.join(__dirname, "client")));
mongoose.connect("mongodb://127.0.0.1:27017/chatapp")
.then(() => console.log("MongoDB Connected"))
.catch(err => console.log(err));


// ===== USER MODEL =====
const userSchema = new mongoose.Schema({
  username: String,
  password: String
});

userSchema.pre("save", async function () {
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function (password) {
  return bcrypt.compare(password, this.password);
};

const User = mongoose.model("User", userSchema);


// ===== MESSAGE MODEL =====
const messageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  room: String,
  message: String,
  createdAt: { type: Date, default: Date.now }
});

const Message = mongoose.model("Message", messageSchema);


// ===== AUTH ROUTES =====
app.post("/register", async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.create({ username, password });
    res.json({ msg: "User Registered" });
  } catch {
    res.status(400).json({ msg: "Error registering user" });
  }
});

app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });

  if (!user || !(await user.comparePassword(password)))
    return res.status(400).json({ msg: "Invalid credentials" });

  const token = jwt.sign({ id: user._id }, "secretkey");
  res.json({ token });
});


// ===== SOCKET AUTH =====
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error("No token"));

  try {
    const decoded = jwt.verify(token, "secretkey");
    socket.userId = decoded.id;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});


// ===== SOCKET EVENTS =====
io.on("connection", (socket) => {
  console.log("User connected:", socket.userId);

  socket.on("joinRoom", async (room) => {
    socket.join(room);

    // old messages bhejo
    const messages = await Message.find({ room });
    socket.emit("oldMessages", messages);
  });

  socket.on("sendMessage", async ({ room, message }) => {
    const newMessage = await Message.create({
      sender: socket.userId,
      room,
      message
    });

    io.to(room).emit("receiveMessage", newMessage);
  });

  socket.on("typing", (room) => {
    socket.to(room).emit("typing");
  });

  socket.on("disconnect", () => {
    console.log("User disconnected");
  });
});


server.listen(5000, () => {
  console.log("Server running on http://localhost:5000");
});