// Chờ cho toàn bộ HTML được tải xong
document.addEventListener('DOMContentLoaded', () => {

    // --- Biến toàn cục cho Chat ---
    let eventSource = null; // Giữ kết nối stream
    let isStreaming = false; // Cờ kiểm tra AI có đang trả lời hay không

    // --- Lấy các phần tử DOM ---
    const canvasContainer = document.getElementById('canvas-container');
    const chatLog = document.getElementById('chat-log');
    const inputForm = document.getElementById('input-bar'); // Đây là thẻ <form>
    const promptInput = document.getElementById('prompt-input');
    const sendButton = document.getElementById('send-button');
    const micButton = document.getElementById('mic-button');

    // --- KHỞI CHẠY CÁC MÔ-ĐUN ---
    initThreeJS();
    initChat();
    initSpeechRecognition();

    // ===================================================================
    // PHẦN 1: KHỞI TẠO 3D (THREE.JS)
    // ===================================================================
    function initThreeJS() {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.z = 5;

        const renderer = new THREE.WebGLRenderer({ alpha: true }); // 'alpha: true' để nền trong suốt
        renderer.setSize(window.innerWidth, window.innerHeight);
        canvasContainer.appendChild(renderer.domElement);

        // Đối tượng 3D (Khối lập phương thay cho nhân vật)
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
        const cube = new THREE.Mesh(geometry, material);
        scene.add(cube);

        // Vòng lặp Animation
        function animate() {
            requestAnimationFrame(animate);
            cube.rotation.x += 0.01;
            cube.rotation.y += 0.01;
            renderer.render(scene, camera);
        }
        animate();

        // Xử lý khi thay đổi kích thước cửa sổ
        window.addEventListener('resize', () => {
            renderer.setSize(window.innerWidth, window.innerHeight);
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
        });
    }

    // ===================================================================
    // PHẦN 2: KHỞI TẠO LOGIC CHAT
    // ===================================================================
    function initChat() {
        // Chỉ cần lắng nghe sự kiện 'submit' của form
        inputForm.addEventListener('submit', handleFormSubmit);
        micButton.addEventListener('click', toggleSpeechRecognition);
    }

    /**
     * Xử lý khi người dùng gửi form (nhấn Enter hoặc click nút)
     */
    function handleFormSubmit(event) {
        event.preventDefault(); // Ngăn trang tải lại

        if (isStreaming) {
            return; // Nếu AI đang nói, không làm gì cả
        }

        const prompt = promptInput.value.trim(); // Lấy và cắt khoảng trắng
        if (!prompt) {
            return; // Không gửi nếu ô trống
        }

        // Gửi tin nhắn
        sendMessage(prompt);
        
        // Xóa ô nhập liệu ngay lập tức
        promptInput.value = '';
    }

    /**
     * Gửi prompt đến backend và lắng nghe stream
     */
    function sendMessage(prompt) {
        // 1. Khóa giao diện
        setStreamingState(true);

        // 2. Hiển thị tin nhắn người dùng
        displayMessage(prompt, 'user');

        // 3. Tạo bong bóng chat "đang nghĩ" cho AI
        const aiMessageElement = displayMessage("Bố mày đang nghĩ...", 'ai');
        let fullMessage = ""; // Biến để nối các chunk

        // 4. Mã hóa prompt và tạo kết nối EventSource
        const encodedPrompt = encodeURIComponent(prompt);
        eventSource = new EventSource(`/api/chat?prompt=${encodedPrompt}`);

        // 5. Khi nhận được một mẩu dữ liệu (message)
        eventSource.onmessage = (event) => {
            const data = JSON.parse(event.data);

            // 5.1. Nếu có lỗi từ server
            if (data.error) {
                aiMessageElement.textContent = data.error;
                aiMessageElement.style.color = 'red';
                closeStream();
                return;
            }

            // 5.2. Nếu stream đã xong
            if (data.done) {
                closeStream();
                // Đọc to câu trả lời KHI đã nhận xong
                if (fullMessage) {
                    speak(fullMessage);
                }
                return;
            }

            // 5.3. Nhận một chunk văn bản
            if (data.chunk) {
                // Xóa chữ "Bibo đang nghĩ..." ở lần nhận chunk đầu tiên
                if (aiMessageElement.textContent === "Bibo đang nghĩ...") {
                    aiMessageElement.textContent = "";
                }
                
                // Nối chunk mới vào tin nhắn
                fullMessage += data.chunk;
                aiMessageElement.textContent = fullMessage;
                
                // Luôn cuộn xuống tin nhắn mới nhất
                chatLog.scrollTop = chatLog.scrollHeight;
            }
        };

        // 6. Xử lý khi lỗi kết nối (mất mạng, server sập)
        eventSource.onerror = (error) => {
            console.error("Lỗi EventSource:", error);
            aiMessageElement.textContent = "Lỗi kết nối, không thể nhận phản hồi.";
            aiMessageElement.style.color = 'red';
            closeStream();
        };
    }

    /**
     * Đóng kết nối stream và mở lại giao diện
     */
    function closeStream() {
        if (eventSource) {
            eventSource.close(); // Đóng kết nối
            eventSource = null;
        }
        setStreamingState(false); // Mở lại giao diện
    }

    /**
     * Khóa hoặc mở khóa ô nhập liệu và nút gửi
     */
    function setStreamingState(streaming) {
        isStreaming = streaming;
        promptInput.disabled = streaming;
        sendButton.disabled = streaming;
        micButton.disabled = streaming;
    }

    // ===================================================================
    // PHẦN 3: CÁC HÀM TIỆN ÍCH
    // ===================================================================
    // public/app.js

// ===================================================================
// PHẦN 3: LOGIC GHI ÂM (WEB SPEECH API)
// ===================================================================
    function initSpeechRecognition() {
        // Kiểm tra trình duyệt có hỗ trợ không
        window.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        
        if (!window.SpeechRecognition) {
            console.error("Trình duyệt của bạn không hỗ trợ Speech Recognition.");
            micButton.disabled = true;
            micButton.textContent = '🚫'; // Báo lỗi
            return;
        }

        recognition = new SpeechRecognition();
        recognition.lang = 'vi-VN';
        
        // --- THAY ĐỔI QUAN TRỌNG ---
        recognition.continuous = true;   // <-- BẬT chế độ nghe liên tục
        recognition.interimResults = false; // Chỉ trả kết quả cuối (sau khi ngắt nghỉ)
        // -------------------------

        // Khi trình ghi âm nhận diện được giọng nói
        recognition.onresult = (event) => {
            // Lấy kết quả MỚI NHẤT
            const transcript = event.results[event.results.length - 1][0].transcript;
            
            // Nối kết quả mới vào ô chat (thêm dấu cách)
            promptInput.value += transcript.trim() + ' ';
            
            // --- XÓA ---
            // Không tự động gửi tin nhắn nữa. Người dùng sẽ tự nhấn "Gửi".
            // handleFormSubmit(new Event('submit')); 
        };

        // Xử lý lỗi
        recognition.onerror = (event) => {
            console.error("Lỗi Speech Recognition:", event.error);
            if (event.error === 'no-speech') {
                // Lỗi này sẽ xảy ra liên tục khi bật continuous, nên ta bỏ qua
            } else if (event.error === 'audio-capture') {
                alert("Không tìm thấy micro. Bạn kiểm tra lại nhé!");
            } else if (event.error === 'not-allowed') {
                alert("Bạn cần cho phép trang web sử dụng micro nhé!");
            }
            
            // Khi có lỗi nghiêm trọng, tắt mic
            micButton.classList.remove('is-listening');
            promptInput.placeholder = "Nói gì đó với Bibo...";
        };
        
        // Khi ngừng ghi âm (CHỈ khi ta gọi .stop() hoặc có lỗi)
        recognition.onend = () => {
            micButton.classList.remove('is-listening'); // Tắt hiệu ứng đỏ
            promptInput.placeholder = "Nói gì đó với Bibo...";
        };
    }

    /**
     * Bật/Tắt trình ghi âm khi nhấn nút mic
     */
    function toggleSpeechRecognition() {
        if (!recognition) return; // Chưa khởi tạo

        if (micButton.classList.contains('is-listening')) {
            // Nếu đang nghe -> bắt nó dừng
            recognition.stop();
            micButton.classList.remove('is-listening');
        } else {
            // Nếu đang không nghe -> bắt đầu nghe
            try {
                recognition.start();
                micButton.classList.add('is-listening'); // Bật hiệu ứng đỏ
                promptInput.value = ""; // Xóa ô chat
                promptInput.placeholder = "Bố đang nghe..."; // Đổi chữ
            } catch (error) {
                // Xử lý nếu gọi start() quá nhanh
                console.error("Lỗi khi bắt đầu ghi âm:", error);
                micButton.classList.remove('is-listening');
            }
        }
        
        // Đặt lại placeholder sau khi nói xong
        recognition.onend = () => {
            micButton.classList.remove('is-listening');
            promptInput.placeholder = "Nói gì đó với Bố mày đi...";
        };
    }
    /**
     * Hiển thị một tin nhắn mới trong hộp thoại
     * Trả về element của tin nhắn đó
     */
    function displayMessage(message, sender) {
        const messageElement = document.createElement('div');
        messageElement.textContent = message;
        messageElement.className = (sender === 'user') ? 'user-message' : 'ai-message';
        chatLog.appendChild(messageElement);

        // Tự động cuộn xuống tin nhắn mới nhất
        chatLog.scrollTop = chatLog.scrollHeight;
        
        return messageElement; // Trả về để có thể cập nhật (cho AI)
    }


/**
 * Đọc to văn bản dùng Web Speech API (Phiên bản nâng cấp)
 */
    function speak(text) {
        // Dừng mọi giọng nói đang phát (nếu có)
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);

        // --- BẮT ĐẦU NÂNG CẤP TÌM GIỌNG ĐỌC ---

        // 1. Lấy danh sách TẤT CẢ giọng nói có sẵn trên máy
        const voices = window.speechSynthesis.getVoices();
        
        // 2. Tìm giọng 'vi-VN' nghe hay nhất
        // (Ưu tiên "Google" > "Microsoft" > "Bất kỳ")
        
        let bestVoice = voices.find(v => v.lang === 'vi-VN' && v.name.includes('Google'));
        
        if (!bestVoice) {
            bestVoice = voices.find(v => v.lang === 'vi-VN' && v.name.includes('Microsoft'));
        }
        
        if (!bestVoice) {
            bestVoice = voices.find(v => v.lang === 'vi-VN');
        }

        // 3. Nếu tìm thấy, gán giọng đó
        if (bestVoice) {
            utterance.voice = bestVoice;
            console.log("Đã tìm thấy giọng Việt hóa:", bestVoice.name);
        } else {
            // Nếu không tìm thấy (do trình duyệt chưa tải kịp)
            // thì cứ dùng ngôn ngữ mặc định
            utterance.lang = 'vi-VN'; 
        }
        
        // --- KẾT THÚC NÂNG CẤP ---

        utterance.rate = 0.9;    // Tốc độ (1 là bình thường)
        utterance.pitch = 1.1;   // Độ cao (1 là bình thường)

        window.speechSynthesis.speak(utterance);
    }
});
