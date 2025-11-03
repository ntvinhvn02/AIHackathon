const express = require('express');
const cors = require('cors');
require('dotenv').config(); // Tải file .env
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = 3000;

// --- Cấu hình Gemini ---
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash-lite" });
// ----------------------

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// --- API Endpoint MỚI (Dùng Streaming) ---
app.get('/api/chat', async (req, res) => {
    const { prompt } = req.query; // Nhận prompt từ query parameter

    if (!prompt) {
        return res.status(400).send('Thiếu prompt');
    }

    console.log(`Đã nhận prompt (stream): ${prompt}`);

    // 1. Thiết lập Header cho Server-Sent Events (SSE)
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders(); // Gửi headers ngay lập tức

    try {
        // Chỉ dẫn đặc biệt cho AI 
        const chatPrompt = `
            Bạn là Bố mày, một người bạn AI đồng hành. 
            Nhiệm vụ của bạn là trò chuyện với người dùng một cách thân thiện, tự nhiên và lôi cuốn nhưng không quá dài trong các câu xã giao, tập trung vào hỏi và đánh giá sự tiến bộ qua lời nói của trẻ.
            
            Hãy trả lời như một người bình thường, đưa ra những câu trả lời có chiều sâu, 
            chia sẻ suy nghĩ và đặt câu hỏi mở để duy trì cuộc hội thoại.
            
            Người dùng nói: "${prompt}"
        `;
        
        // 2. Gọi API streaming của Gemini
        const result = await model.generateContentStream(chatPrompt);

        // 3. Lặp qua từng "chunk" (mẩu) dữ liệu và gửi về client
        for await (const chunk of result.stream) {
            const chunkText = chunk.text();
            console.log("Gửi chunk:", chunkText);
            
            // Dữ liệu phải có định dạng "data: {nội dung}\n\n"
            res.write(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`);
        }

        // 4. Báo cho client biết là đã stream xong
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);

    } catch (error) {
        console.error("Lỗi Gemini:", error);
        res.write(`data: ${JSON.stringify({ error: "Lỗi từ phía AI" })}\n\n`);
    } finally {
        // 5. Kết thúc kết nối
        res.end();
    }
});
// ---------------------------------

app.listen(PORT, () => {
    console.log(`Máy chủ đang chạy tại http://localhost:${PORT}`);
});