const PUZZLE_SIZE = 3;
let puzzlePieces = [];
let moves = 0;
let timer = 0;
let timerInterval = null;

const PASSWORDS = {
    lock: '20260225',
    album: 'nanjing',
    coupon: '0519'
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;

let isPlaying = false;
let startTime = 0;
let animationFrameId = null;
let currentSongIndex = 0;
let audioElement = null;

const songs = [];

let db = null;

function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('MusicDB', 1);
        
        request.onerror = () => reject(request.error);
        
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };
        
        request.onupgradeneeded = (event) => {
            const database = event.target.result;
            if (!database.objectStoreNames.contains('songs')) {
                database.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
            }
        };
    });
}

function loadSavedSongs() {
    if (!db) {
        initDB().then(loadSavedSongsFromDB).catch(() => {
            const savedSongs = localStorage.getItem('savedSongs');
            if (savedSongs) {
                try {
                    const parsedSongs = JSON.parse(savedSongs);
                    if (parsedSongs.length > 0) {
                        songs.push(...parsedSongs);
                        renderPlaylist();
                    }
                } catch (e) {
                    console.log('加载保存的音乐失败:', e);
                }
            }
        });
        return;
    }
    loadSavedSongsFromDB();
}

function loadSavedSongsFromDB() {
    const transaction = db.transaction(['songs'], 'readonly');
    const store = transaction.objectStore('songs');
    const request = store.getAll();
    
    request.onsuccess = () => {
        const savedSongs = request.result;
        if (savedSongs && savedSongs.length > 0) {
            savedSongs.forEach(song => {
                if (song.audioBlob) {
                    song.audioFile = URL.createObjectURL(song.audioBlob);
                }
            });
            songs.push(...savedSongs);
            renderPlaylist();
        }
    };
    
    request.onerror = () => {
        console.log('从IndexedDB加载音乐失败:', request.error);
    };
}

function saveSongs() {
    if (!db) {
        try {
            const songsToSave = songs.map(song => ({
                title: song.title,
                artist: song.artist,
                duration: song.duration,
                icon: song.icon,
                audioFile: song.audioFile
            }));
            localStorage.setItem('savedSongs', JSON.stringify(songsToSave));
        } catch (e) {
            console.log('保存音乐失败:', e);
            alert('音乐文件太大，无法保存！请检查浏览器存储设置。');
        }
        return;
    }
    
    const transaction = db.transaction(['songs'], 'readwrite');
    const store = transaction.objectStore('songs');
    
    store.clear();
    
    songs.forEach(song => {
        const songData = {
            title: song.title,
            artist: song.artist,
            duration: song.duration,
            icon: song.icon
        };
        
        if (song.audioBlob) {
            songData.audioBlob = song.audioBlob;
        } else if (song.audioFile) {
            fetch(song.audioFile)
                .then(res => res.blob())
                .then(blob => {
                    songData.audioBlob = blob;
                    store.put(songData);
                });
        }
    });
    
    transaction.oncomplete = () => {
        console.log('音乐保存成功');
    };
    
    transaction.onerror = () => {
        console.log('保存音乐失败:', transaction.error);
        alert('保存音乐失败，请重试');
    };
}

function renderPlaylist() {
    const playlist = document.getElementById('playlist');
    playlist.innerHTML = '';
    
    if (songs.length === 0) {
        playlist.innerHTML = '<div class="empty-playlist" id="empty-playlist"><p>暂无音乐，点击上方按钮上传歌曲吧！</p></div>';
        document.getElementById('song-title').textContent = '暂无音乐';
        document.getElementById('song-artist').textContent = '🎵 请上传歌曲';
        document.getElementById('album-cover').textContent = '🎵';
        document.getElementById('total-time').textContent = '0:00';
        return;
    }
    
    document.getElementById('empty-playlist').style.display = 'none';
    
    songs.forEach((song, idx) => {
        const item = document.createElement('div');
        item.className = `playlist-item ${idx === currentSongIndex ? 'active' : ''}`;
        item.dataset.song = idx;
        item.innerHTML = `
            <span class="playlist-icon">${song.icon}</span>
            <div class="playlist-info">
                <span class="playlist-title">${song.title}</span>
                <span class="playlist-artist">${song.artist}</span>
            </div>
            <span class="playlist-duration">3:00</span>
            <button class="delete-btn" data-song="${idx}">✕</button>
        `;
        
        item.querySelector('.playlist-info').addEventListener('click', () => {
            stopMusic();
            currentSongIndex = idx;
            document.getElementById('progress').style.width = '0%';
            document.getElementById('current-time').textContent = '0:00';
            updateSongInfo();
        });
        
        item.querySelector('.delete-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteSong(idx);
        });
        
        playlist.appendChild(item);
    });
    
    if (currentSongIndex < songs.length) {
        updateSongInfo();
    }
}

function updateTime() {
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const timeStr = `${hours}:${minutes}`;
    
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const dayName = days[now.getDay()];
    const monthName = months[now.getMonth()];
    const date = now.getDate();
    const dateStr = `${dayName}, ${monthName} ${date}`;
    
    const lockTimeLarge = document.getElementById('lock-time-large');
    const lockDate = document.getElementById('lock-date');
    const lockTime = document.getElementById('lock-time');
    const homeTime = document.querySelector('#home-screen .time');
    
    if (lockTimeLarge) lockTimeLarge.textContent = timeStr;
    if (lockDate) lockDate.textContent = dateStr;
    if (lockTime) lockTime.textContent = timeStr;
    if (homeTime) homeTime.textContent = timeStr;
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
        screen.style.display = 'none';
    });
    const targetScreen = document.getElementById(screenId);
    if (targetScreen) {
        targetScreen.classList.add('active');
        targetScreen.style.display = 'block';
    }
}

function showError(elementId, message) {
    const errorElement = document.getElementById(elementId);
    errorElement.textContent = message;
    errorElement.style.display = 'block';
    setTimeout(() => {
        errorElement.style.display = 'none';
    }, 3000);
}

function sendMessage() {
    const input = document.getElementById('chat-input');
    const message = input.value.trim();
    if (!message) return;

    const messagesContainer = document.getElementById('chat-messages');
    
    const sentMessage = document.createElement('div');
    sentMessage.className = 'message sent';
    sentMessage.innerHTML = `<div class="message-content">${message}</div><div class="message-time">刚刚</div>`;
    messagesContainer.appendChild(sentMessage);

    input.value = '';
    messagesContainer.scrollTop = messagesContainer.scrollHeight;

    setTimeout(() => {
        const replies = [
            '好的呀！',
            '哈哈，我也这么觉得~',
            '真的吗？太棒了！',
            '嗯嗯，知道啦！',
            '等你哦！',
            '😘'
        ];
        const reply = replies[Math.floor(Math.random() * replies.length)];
        
        const receivedMessage = document.createElement('div');
        receivedMessage.className = 'message received';
        receivedMessage.innerHTML = `<div class="message-content">${reply}</div><div class="message-time">刚刚</div>`;
        messagesContainer.appendChild(receivedMessage);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }, 1000);
}

function initPuzzle() {
    puzzlePieces = [1, 2, 3, 4, 5, 6, 7, 8, 0];
    shufflePuzzle();
    moves = 0;
    timer = 0;
    updatePuzzleDisplay();
    updatePuzzleInfo();
    startTimer();
}

function shufflePuzzle() {
    for (let i = puzzlePieces.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [puzzlePieces[i], puzzlePieces[j]] = [puzzlePieces[j], puzzlePieces[i]];
    }
    if (!isSolvable()) {
        shufflePuzzle();
    }
}

function isSolvable() {
    let inversions = 0;
    const flatPieces = puzzlePieces.filter(p => p !== 0);
    
    for (let i = 0; i < flatPieces.length - 1; i++) {
        for (let j = i + 1; j < flatPieces.length; j++) {
            if (flatPieces[i] > flatPieces[j]) {
                inversions++;
            }
        }
    }
    
    return inversions % 2 === 0;
}

function updatePuzzleDisplay() {
    const board = document.getElementById('puzzle-board');
    board.innerHTML = '';
    
    puzzlePieces.forEach((piece, index) => {
        const div = document.createElement('div');
        div.className = `puzzle-piece ${piece === 0 ? 'empty' : ''}`;
        div.dataset.index = index;
        
        if (piece !== 0) {
            const emojis = ['🎨', '🌅', '💑', '💕', '🌹', '✨', '🌟', '💖'];
            div.textContent = emojis[piece - 1];
            div.addEventListener('click', () => movePiece(index));
        }
        
        board.appendChild(div);
    });
}

function movePiece(index) {
    const emptyIndex = puzzlePieces.indexOf(0);
    const row = Math.floor(index / PUZZLE_SIZE);
    const col = index % PUZZLE_SIZE;
    const emptyRow = Math.floor(emptyIndex / PUZZLE_SIZE);
    const emptyCol = emptyIndex % PUZZLE_SIZE;
    
    if ((Math.abs(row - emptyRow) === 1 && col === emptyCol) ||
        (Math.abs(col - emptyCol) === 1 && row === emptyRow)) {
        [puzzlePieces[index], puzzlePieces[emptyIndex]] = [puzzlePieces[emptyIndex], puzzlePieces[index]];
        moves++;
        updatePuzzleDisplay();
        updatePuzzleInfo();
        
        if (isComplete()) {
            completePuzzle();
        }
    }
}

function isComplete() {
    for (let i = 0; i < puzzlePieces.length - 1; i++) {
        if (puzzlePieces[i] !== i + 1) return false;
    }
    return puzzlePieces[puzzlePieces.length - 1] === 0;
}

function completePuzzle() {
    stopTimer();
    document.getElementById('puzzle-complete').style.display = 'block';
}

function updatePuzzleInfo() {
    document.getElementById('moves').textContent = `步数: ${moves}`;
    const mins = String(Math.floor(timer / 60)).padStart(2, '0');
    const secs = String(timer % 60).padStart(2, '0');
    document.getElementById('timer').textContent = `时间: ${mins}:${secs}`;
}

function startTimer() {
    stopTimer();
    timerInterval = setInterval(() => {
        timer++;
        updatePuzzleInfo();
    }, 1000);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initDB().then(() => {
        loadSavedSongs();
    }).catch(() => {
        console.log('IndexedDB不可用，将使用localStorage');
        loadSavedSongs();
    });
    updateTime();
    setInterval(updateTime, 1000);

    document.getElementById('unlock-btn').addEventListener('click', () => {
        const password = document.getElementById('lock-password').value;
        if (password === PASSWORDS.lock) {
            showScreen('home-screen');
        } else {
            showError('lock-error', '密码错误，请重试');
        }
    });

    document.getElementById('lock-password').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            document.getElementById('unlock-btn').click();
        }
    });

    document.getElementById('app-album').addEventListener('click', () => {
        showScreen('album-screen');
    });

    document.getElementById('app-memo').addEventListener('click', () => {
        showScreen('memo-screen');
    });



    document.getElementById('app-settings').addEventListener('click', () => {
        showScreen('settings-screen');
    });

    document.getElementById('app-honor').addEventListener('click', () => {
        showScreen('honor-screen');
    });

    document.getElementById('app-valorant').addEventListener('click', () => {
        showScreen('valorant-screen');
        refreshShop();
    });

    document.getElementById('refresh-btn').addEventListener('click', () => {
        refreshShop();
    });

    document.querySelectorAll('.back-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            showScreen('home-screen');
            document.getElementById('puzzle-complete').style.display = 'none';
        });
    });

    document.getElementById('puzzle-photo').addEventListener('click', () => {
        showScreen('puzzle-screen');
        initPuzzle();
    });

    document.getElementById('shuffle-btn').addEventListener('click', () => {
        shufflePuzzle();
        moves = 0;
        timer = 0;
        updatePuzzleDisplay();
        updatePuzzleInfo();
        startTimer();
    });

    document.getElementById('puzzle-back').addEventListener('click', () => {
        document.getElementById('puzzle-complete').style.display = 'none';
        showScreen('album-screen');
    });

    document.getElementById('secret-item').addEventListener('click', () => {
        showScreen('secret-screen');
    });

    document.getElementById('receive-gift-btn').addEventListener('click', () => {
        document.getElementById('receive-gift-btn').style.display = 'none';
        document.getElementById('video-section').style.display = 'block';
        document.getElementById('coupon-section').style.display = 'block';
    });

    document.getElementById('redeem-btn').addEventListener('click', () => {
        const coupon = document.getElementById('coupon-input').value;
        if (coupon === PASSWORDS.coupon) {
            document.getElementById('gift-modal').classList.add('show');
            document.getElementById('coupon-error').style.display = 'none';
            document.getElementById('coupon-section').style.display = 'none';
            document.getElementById('gift-image-container').style.display = 'block';
            document.getElementById('final-message').style.display = 'block';
        } else {
            document.getElementById('coupon-error').style.display = 'block';
            setTimeout(() => {
                document.getElementById('coupon-error').style.display = 'none';
            }, 3000);
        }
    });

    document.querySelector('.modal-close').addEventListener('click', () => {
        document.getElementById('gift-modal').classList.remove('show');
    });

    document.getElementById('gift-modal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('gift-modal')) {
            document.getElementById('gift-modal').classList.remove('show');
        }
    });

    document.getElementById('coupon-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            document.getElementById('redeem-btn').click();
        }
    });

    document.getElementById('app-music').addEventListener('click', () => {
        showScreen('music-screen');
    });

    document.getElementById('app-camera').addEventListener('click', () => {
        showScreen('camera-screen');
        initCamera();
    });

    document.getElementById('app-wechat').addEventListener('click', () => {
        showScreen('wechat-screen');
    });

    document.querySelectorAll('.chat-item').forEach(item => {
        item.addEventListener('click', () => {
            const chatId = item.dataset.chat;
            const chatName = item.querySelector('.chat-name').textContent;
            document.getElementById('chat-title').textContent = chatName;
            showScreen('chat-screen');
        });
    });

    document.getElementById('send-btn').addEventListener('click', () => {
        sendMessage();
    });

    document.getElementById('chat-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            sendMessage();
        }
    });

    document.querySelectorAll('.photo-item').forEach(item => {
        item.addEventListener('click', (e) => {
            const img = e.currentTarget.querySelector('img');
            if (img && img.src) {
                document.getElementById('modal-photo').src = img.src;
                document.getElementById('photo-modal').classList.add('show');
            }
        });
    });

    document.querySelector('#photo-modal .modal-close').addEventListener('click', () => {
        document.getElementById('photo-modal').classList.remove('show');
    });

    document.getElementById('photo-modal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('photo-modal')) {
            document.getElementById('photo-modal').classList.remove('show');
        }
    });

    document.getElementById('play-btn').addEventListener('click', () => {
        toggleMusic();
    });

    document.getElementById('prev-btn').addEventListener('click', () => {
        if (songs.length === 0) return;
        stopMusic();
        currentSongIndex = (currentSongIndex - 1 + songs.length) % songs.length;
        document.getElementById('progress').style.width = '0%';
        document.getElementById('current-time').textContent = '0:00';
        updateSongInfo();
        renderPlaylist();
    });

    document.getElementById('next-btn').addEventListener('click', () => {
        if (songs.length === 0) return;
        stopMusic();
        currentSongIndex = (currentSongIndex + 1) % songs.length;
        document.getElementById('progress').style.width = '0%';
        document.getElementById('current-time').textContent = '0:00';
        updateSongInfo();
        renderPlaylist();
    });

    document.getElementById('upload-btn').addEventListener('click', () => {
        document.getElementById('music-file-input').click();
    });

    document.getElementById('music-file-input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        const fileSize = file.size;
        const fileName = file.name;
        const fileSizeMB = (fileSize / (1024 * 1024)).toFixed(2);
        
        if (fileSize > MAX_FILE_SIZE) {
            alert(`文件 "${fileName}" 大小为 ${fileSizeMB}MB，超过了最大上传限制（10MB）。\n\n建议：\n1. 使用音频压缩工具压缩文件\n2. 选择较小的音频文件（如MP3格式）\n3. 截取音乐片段上传`);
            e.target.value = '';
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (event) => {
            const audioUrl = event.target.result;
            const songTitle = file.name.replace(/\.[^/.]+$/, '');
            
            const audio = new Audio(audioUrl);
            audio.onloadedmetadata = () => {
                const duration = Math.floor(audio.duration) || 180;
                
                const newSong = {
                    title: songTitle,
                    artist: '我的音乐',
                    duration: duration,
                    icon: '🎵',
                    audioFile: audioUrl
                };
                
                fetch(audioUrl)
                    .then(res => res.blob())
                    .then(blob => {
                        newSong.audioBlob = blob;
                        songs.push(newSong);
                        saveSongs();
                        renderPlaylist();
                        alert(`🎵 "${songTitle}" 上传成功！`);
                    });
                
                e.target.value = '';
            };
            audio.onerror = () => {
                const newSong = {
                    title: songTitle,
                    artist: '我的音乐',
                    duration: 180,
                    icon: '🎵',
                    audioFile: audioUrl
                };
                
                fetch(audioUrl)
                    .then(res => res.blob())
                    .then(blob => {
                        newSong.audioBlob = blob;
                        songs.push(newSong);
                        saveSongs();
                        renderPlaylist();
                        alert(`🎵 "${songTitle}" 上传成功！`);
                    });
                
                e.target.value = '';
            };
        };
        reader.readAsDataURL(file);
    });

    function deleteSong(index) {
        if (currentSongIndex === index) {
            stopMusic();
            document.getElementById('progress').style.width = '0%';
            document.getElementById('current-time').textContent = '0:00';
        } else if (currentSongIndex > index) {
            currentSongIndex--;
        }
        
        songs.splice(index, 1);
        saveSongs();
        renderPlaylist();
    }

    document.getElementById('capture-btn').addEventListener('click', () => {
        capturePhoto();
    });

    document.getElementById('flip-camera').addEventListener('click', () => {
        flipCamera();
    });

    document.getElementById('flash-toggle').addEventListener('click', () => {
        toggleFlash();
    });

    document.getElementById('close-preview').addEventListener('click', () => {
        document.getElementById('camera-preview').classList.remove('active');
    });
});

function toggleMusic() {
    if (isPlaying) {
        stopMusic();
    } else {
        playMusic();
    }
}

function playMusic() {
    if (songs.length === 0) {
        alert('请先上传一首歌曲！');
        return;
    }
    
    isPlaying = true;
    startTime = Date.now();
    document.getElementById('play-btn').innerHTML = '⏸️';
    document.getElementById('album-cover').classList.add('playing');
    document.getElementById('music-indicator').classList.add('active');
    
    updateSongInfo();
    
    const song = songs[currentSongIndex];
    if (song.audioFile) {
        playUploadedAudio();
    }
    updateProgress();
}

function updateSongInfo() {
    if (songs.length === 0 || currentSongIndex >= songs.length) return;
    
    const song = songs[currentSongIndex];
    document.getElementById('song-title').textContent = song.title;
    document.getElementById('song-artist').textContent = `🎵 ${song.artist}`;
    document.getElementById('album-cover').textContent = song.icon;
    document.getElementById('total-time').textContent = `${Math.floor(song.duration / 60)}:${(song.duration % 60).toString().padStart(2, '0')}`;
}

function stopMusic() {
    isPlaying = false;
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }
    if (audioElement) {
        audioElement.pause();
        audioElement = null;
    }
    document.getElementById('play-btn').innerHTML = '▶️';
    document.getElementById('album-cover').classList.remove('playing');
    document.getElementById('music-indicator').classList.remove('active');
}

function playUploadedAudio() {
    const song = songs[currentSongIndex];
    if (audioElement) {
        audioElement.pause();
    }
    
    audioElement = new Audio(song.audioFile);
    audioElement.volume = document.getElementById('volume-slider').value / 100;
    audioElement.play().catch(err => {
        console.log('播放失败:', err);
    });
    
    audioElement.addEventListener('ended', () => {
        if (isPlaying) {
            currentSongIndex = (currentSongIndex + 1) % songs.length;
            stopMusic();
            playMusic();
        }
    });
}

function playCurrentSong() {
    if (!audioContext || !isPlaying) return;
}

function updateProgress() {
    if (!isPlaying || songs.length === 0) return;
    
    const song = songs[currentSongIndex];
    const elapsed = (Date.now() - startTime) / 1000;
    const progress = Math.min((elapsed / song.duration) * 100, 100);
    
    document.getElementById('progress').style.width = `${progress}%`;
    
    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    document.getElementById('current-time').textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    
    if (progress >= 100) {
        startTime = Date.now();
    }
    
    animationFrameId = requestAnimationFrame(updateProgress);
}

let videoStream = null;
let currentCamera = 'environment';

function initCamera() {
    const video = document.createElement('video');
    video.id = 'camera-video';
    video.autoplay = true;
    video.playsInline = true;
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    
    const cameraFrame = document.querySelector('.camera-frame');
    if (cameraFrame && !document.getElementById('camera-video')) {
        cameraFrame.insertBefore(video, cameraFrame.firstChild);
    }
    
    navigator.mediaDevices.getUserMedia({
        video: { facingMode: currentCamera }
    }).then(stream => {
        videoStream = stream;
        video.srcObject = stream;
    }).catch(err => {
        console.log('无法访问摄像头:', err);
    });
}

function capturePhoto() {
    const video = document.getElementById('camera-video');
    const preview = document.getElementById('camera-preview');
    const previewImg = document.getElementById('preview-img');
    
    if (video && videoStream) {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        const photoData = canvas.toDataURL('image/png');
        previewImg.innerHTML = '';
        const img = document.createElement('img');
        img.src = photoData;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        previewImg.appendChild(img);
        preview.classList.add('active');
    } else {
        const photos = [
            '🎂', '🎉', '🎁', '💕', '💝', '✨', '🌟', '💖'
        ];
        previewImg.innerHTML = photos[Math.floor(Math.random() * photos.length)];
        preview.classList.add('active');
    }
}

function flipCamera() {
    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
    }
    
    currentCamera = currentCamera === 'environment' ? 'user' : 'environment';
    
    setTimeout(() => {
        initCamera();
    }, 100);
    
    alert(currentCamera === 'environment' ? '已切换到后置摄像头！' : '已切换到前置摄像头！');
}

function toggleFlash() {
    const flashBtn = document.getElementById('flash-toggle');
    if (flashBtn.innerHTML === '⚡') {
        flashBtn.innerHTML = '🌙';
        alert('闪光灯已关闭');
    } else {
        flashBtn.innerHTML = '⚡';
        alert('闪光灯已开启');
    }
}

const weapons = [
    { name: '幻影', type: '步枪', price: 2900, emoji: '🔫', rarity: '普通' },
    { name: '鬼魅', type: '手枪', price: 500, emoji: '🔫', rarity: '普通' },
    { name: '奥丁', type: '机枪', price: 3200, emoji: '🔫', rarity: '普通' },
    { name: '判官', type: '霰弹枪', price: 1850, emoji: '🔫', rarity: '普通' },
    { name: '狂徒', type: '步枪', price: 2900, emoji: '🔫', rarity: '普通' },
    { name: '暴徒', type: '步枪', price: 2050, emoji: '🔫', rarity: '普通' },
    { name: '战神', type: '机枪', price: 1600, emoji: '🔫', rarity: '普通' },
    { name: '短管', type: '霰弹枪', price: 1000, emoji: '🔫', rarity: '普通' },
    { name: '正义', type: '手枪', price: 800, emoji: '🔫', rarity: '普通' },
    { name: '雄鹿', type: '霰弹枪', price: 2200, emoji: '🔫', rarity: '普通' },
    { name: '冲锋枪', type: '冲锋枪', price: 1400, emoji: '🔫', rarity: '普通' },
    { name: '狙击枪', type: '狙击枪', price: 4700, emoji: '🎯', rarity: '稀有' },
    { name: '电击枪', type: '手枪', price: 200, emoji: '⚡', rarity: '普通' },
    { name: '刀', type: '近战', price: 350, emoji: '🗡️', rarity: '普通' },
    { name: 'Ares', type: '机枪', price: 1700, emoji: '🔫', rarity: '普通' },
    { name: 'Bulldog', type: '步枪', price: 2100, emoji: '🔫', rarity: '普通' }
];

function refreshShop() {
    const shopItems = document.getElementById('shop-items');
    shopItems.innerHTML = '';
    
    const shuffled = [...weapons].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, 4);
    
    selected.forEach((weapon, index) => {
        const item = document.createElement('div');
        item.className = `shop-item rarity-${weapon.rarity.toLowerCase()}`;
        item.innerHTML = `
            <div class="weapon-emoji">${weapon.emoji}</div>
            <div class="weapon-info">
                <span class="weapon-name">${weapon.name}</span>
                <span class="weapon-type">${weapon.type}</span>
            </div>
            <div class="weapon-price">💰 ${weapon.price}</div>
        `;
        shopItems.appendChild(item);
    });
}