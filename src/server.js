import "dotenv/config";
import app from "./app";
import { connectDB } from "./config/database";
const port = Number(process.env.PORT ?? 3000);
async function startServer() {
    try {
        await connectDB();
        app.listen(port, () => {
            console.log(`Server running on http://localhost:${port}`);
        });
    }
    catch (error) {
        console.error("Failed to start server:", error);
        process.exitCode = 1;
    }
}
void startServer();
