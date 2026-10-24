import express from "express";

const server = express();

server.listen(9000, () => {
    console.log("Sidecar server running on port 9000");
})