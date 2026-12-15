import http.server
import json
import os
import random
import string
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

BOT_TOKEN = "9131121425:AAHZaCUUh1c0QorzpwWxOEkThmrGZsIz6Fk"
PORT = int(os.environ.get("PORT", 8080))

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)
SUBMISSIONS_FILE = DATA_DIR / "submissions.json"
USERS_FILE = DATA_DIR / "users.json"

DATA_LOCK = threading.Lock()


def load_json(path: Path, default):
    if not path.exists():
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path: Path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def generate_exam_id(existing_ids: set) -> str:
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    while True:
        code = "EXAM-" + "".join(random.choices(chars, k=6))
        if code not in existing_ids:
            return code


def build_ai_prompt(submission: dict) -> str:
    exam_type = submission.get("examType", "ielts")
    exam_label = "IELTS Writing Mock" if exam_type == "ielts" else "Multilevel (CEFR) Writing"
    student = submission.get("studentName", "O'quvchi")
    tasks = submission.get("tasks", [])

    completed_tasks = [t for t in tasks if (t.get("answer") or "").strip()]
    if not completed_tasks:
        return "Hech qanday javob yozilmagan."

    completed_names = ", ".join(t.get("title", "Task") for t in completed_tasks)

    lines = [
        f"Sen tajribali, xolis va qattiqqo'l {exam_label} eksaminatorisan.",
        "QAT'IY QOIDALAR:",
        "1. Xolis va adolatli bahola. Agar o'quvchi xato yozgan bo'lsa, hech qachon 'zo'r', 'ajoyib' deb maqtama — xatolarni ochiq va aniq ko'rsat.",
        f"2. O'quvchi faqat quyidagi qism(lar)ni yozdi: {completed_names}. FAQAT shu yozilgan qism(lar)ni bahola. Yozilmagan (bo'sh) qismlarni baholama va ular uchun umumiy ballni tushirma.",
        "3. Har bir yozilgan qism uchun alohida:",
        "   - Task Achievement / Task Response",
        "   - Coherence & Cohesion",
        "   - Lexical Resource",
        "   - Grammatical Range & Accuracy",
        "   bo'yicha tahlil qil, aniq xatolarni (grammatika, imlo, so'z tanlash) ko'rsat va to'g'ri variantini yozib ber.",
        "4. Oxirida faqat yozilgan qism(lar) asosida realistik taxminiy ball (IELTS Band Score yoki CEFR daraja/ball) qo'y.",
        "",
        f"O'quvchi: {student}",
        f"Imtihon turi: {exam_label}",
        f"Imtihon ID: {submission.get('examId', '')}",
        "=" * 50,
    ]

    for t in completed_tasks:
        lines.append(f"\n### {t.get('title', 'Task')} ({t.get('wordCount', 0)} so'z)")
        if t.get("prompt"):
            lines.append(f"SAVOL / TOPSHIRIQ:\n{t['prompt']}\n")
        lines.append(f"O'QUVCHI JAVOBI:\n{t['answer']}\n")
        lines.append("-" * 40)

    return "\n".join(lines)


def build_simple_text(submission: dict) -> str:
    exam_type = submission.get("examType", "ielts")
    exam_label = "IELTS Writing Mock" if exam_type == "ielts" else "Multilevel (CEFR) Writing"
    lines = [
        f"IMTIHON NATIJASI ({exam_label})",
        f"Imtihon ID: {submission.get('examId', '')}",
        f"O'quvchi: {submission.get('studentName', '')}",
        f"Ustoz: @{submission.get('teacherUsername', '-') or '-'}",
        f"Sana: {submission.get('createdAt', '')}",
        "=" * 50,
    ]
    for t in submission.get("tasks", []):
        ans = (t.get("answer") or "").strip()
        lines.append(f"\n[{t.get('title', 'Task')}] — {t.get('wordCount', 0)} so'z")
        if t.get("prompt"):
            lines.append(f"Savol: {t['prompt']}\n")
        lines.append(ans if ans else "(Yozilmagan)")
        lines.append("-" * 40)
    return "\n".join(lines)


def tg_request(method: str, payload: dict = None):
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if payload else "GET")
    with urllib.request.urlopen(req, timeout=35) as resp:
        return json.loads(resp.read().decode("utf-8"))


def tg_send_document(chat_id: int, filename: str, content: str, caption: str = ""):
    boundary = "----AntigravityBoundary7MA4YWxkTrZu0gW"
    parts = []
    parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"chat_id\"\r\n\r\n{chat_id}\r\n".encode("utf-8"))
    if caption:
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"caption\"\r\n\r\n{caption}\r\n".encode("utf-8"))
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"document\"; filename=\"{filename}\"\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n".encode("utf-8")
        + content.encode("utf-8")
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendDocument"
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def send_submission_to_chat(chat_id: int, submission: dict, is_teacher_notify: bool = False):
    exam_type = "IELTS Mock" if submission.get("examType") == "ielts" else "Multilevel Writing"
    completed = [
        f"• {t['title']}: {t.get('wordCount', 0)} so'z"
        for t in submission.get("tasks", [])
        if (t.get("answer") or "").strip()
    ]
    completed_str = "\n".join(completed) if completed else "• Hech narsa yozilmagan"

    header = "🔔 <b>O'quvchingiz writing topshirdi!</b>" if is_teacher_notify else "📄 <b>Imtihon ma'lumotlari</b>"
    text = (
        f"{header}\n\n"
        f"👤 <b>O'quvchi:</b> {submission.get('studentName', 'Nomalum')}\n"
        f"📚 <b>Imtihon:</b> {exam_type}\n"
        f"🆔 <b>Imtihon ID:</b> <code>{submission.get('examId', '')}</code>\n\n"
        f"📝 <b>Yozilgan qismlar:</b>\n{completed_str}"
    )

    exam_id = submission.get("examId", "")
    keyboard = {
        "inline_keyboard": [
            [
                {"text": "🤖 AI Baholash Prompti (.txt)", "callback_data": f"ai:{exam_id}"},
                {"text": "📄 Oddiy variant (.txt)", "callback_data": f"txt:{exam_id}"},
            ]
        ]
    }
    tg_request("sendMessage", {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "reply_markup": keyboard,
    })


def telegram_bot_loop():
    offset = 0
    print("[Telegram Bot] Long-polling ishga tushdi...")
    while True:
        try:
            res = tg_request("getUpdates", {"offset": offset, "timeout": 25})
            for update in res.get("result", []):
                offset = update["update_id"] + 1

                if "message" in update:
                    msg = update["message"]
                    chat_id = msg["chat"]["id"]
                    user = msg.get("from", {})
                    username = (user.get("username") or "").lower().strip()
                    text = (msg.get("text") or "").strip()

                    if username:
                        with DATA_LOCK:
                            users = load_json(USERS_FILE, {})
                            users[username] = {
                                "chat_id": chat_id,
                                "first_name": user.get("first_name", ""),
                                "updated_at": datetime.now().isoformat(),
                            }
                            save_json(USERS_FILE, users)

                    if text.startswith("/start"):
                        welcome = (
                            "👋 <b>Assalomu alaykum! Writing Mock Platforma botiga xush kelibsiz!</b>\n\n"
                            "👨‍🏫 <b>Ustozlar uchun:</b> Agar o'quvchingiz platformada sizning Telegram username'ingizni "
                            f"(masalan, <code>@{username or 'username'}</code>) kiritsa, yozgan ishlari avtomatik sizga keladi.\n\n"
                            "🔍 <b>Imtihonni ko'rish uchun:</b> Istalgan <b>Imtihon ID</b> (masalan: <code>EXAM-8F3K29</code>) ni yuboring."
                        )
                        tg_request("sendMessage", {"chat_id": chat_id, "text": welcome, "parse_mode": "HTML"})
                    elif text == "/users" and username == "sardor_damas":
                        with DATA_LOCK:
                            users = load_json(USERS_FILE, {})
                            subs = load_json(SUBMISSIONS_FILE, {})
                        user_lines = [f"• @{u} ({info.get('first_name', '')})" for u, info in users.items()]
                        sub_lines = [
                            f"• <code>{eid}</code> — {s.get('studentName', '')} ({s.get('examType', '')})"
                            for eid, s in subs.items()
                        ]
                        msg_txt = (
                            f"📊 <b>Bot statistikasi:</b>\n"
                            f"👥 Foydalanuvchilar: <b>{len(users)}</b>\n"
                            f"📝 Topshirilgan imtihonlar: <b>{len(subs)}</b>\n\n"
                            f"<b>Foydalanuvchilar:</b>\n"
                            + ("\n".join(user_lines) if user_lines else "Hozircha yo'q.")
                            + "\n\n<b>Oxirgi imtihon ID lari:</b>\n"
                            + ("\n".join(sub_lines) if sub_lines else "Hozircha yo'q.")
                        )
                        tg_request("sendMessage", {"chat_id": chat_id, "text": msg_txt, "parse_mode": "HTML"})
                    elif text:
                        lookup_id = text.upper().strip()
                        if not lookup_id.startswith("EXAM-") and lookup_id.isdigit():
                            lookup_id = f"EXAM-{lookup_id}"
                        with DATA_LOCK:
                            subs = load_json(SUBMISSIONS_FILE, {})
                        sub = subs.get(lookup_id)
                        if sub:
                            send_submission_to_chat(chat_id, sub, is_teacher_notify=False)
                        else:
                            tg_request("sendMessage", {
                                "chat_id": chat_id,
                                "text": f"❌ <code>{lookup_id}</code> ID bo'yicha imtihon topilmadi. ID ni tekshirib qayta yuboring.",
                                "parse_mode": "HTML",
                            })

                elif "callback_query" in update:
                    cq = update["callback_query"]
                    chat_id = cq["message"]["chat"]["id"]
                    data = cq.get("data", "")
                    tg_request("answerCallbackQuery", {"callback_query_id": cq["id"]})

                    if ":" in data:
                        kind, exam_id = data.split(":", 1)
                        with DATA_LOCK:
                            subs = load_json(SUBMISSIONS_FILE, {})
                        sub = subs.get(exam_id)
                        if not sub:
                            tg_request("sendMessage", {"chat_id": chat_id, "text": "❌ Imtihon topilmadi."})
                            continue
                        if kind == "ai":
                            prompt_txt = build_ai_prompt(sub)
                            tg_send_document(
                                chat_id,
                                f"{exam_id}_AI_Prompt.txt",
                                prompt_txt,
                                caption=f"🤖 {exam_id} — Istalgan AI (ChatGPT, Gemini, Claude) ga tashlab xolis baholating!",
                            )
                        elif kind == "txt":
                            simple_txt = build_simple_text(sub)
                            tg_send_document(
                                chat_id,
                                f"{exam_id}_Writing.txt",
                                simple_txt,
                                caption=f"📄 {exam_id} — Oddiy matn ko'rinishi",
                            )
        except urllib.error.URLError as e:
            print(f"[Telegram Bot] Tarmoq xatosi: {e}")
            time.sleep(5)
        except Exception as e:
            print(f"[Telegram Bot] Xato: {e}")
            time.sleep(3)


class PlatformHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        if self.path == "/api/submit":
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(b'{"error":"Invalid JSON"}')
                return

            with DATA_LOCK:
                subs = load_json(SUBMISSIONS_FILE, {})
                users = load_json(USERS_FILE, {})
                exam_id = generate_exam_id(set(subs.keys()))
                teacher_username = (payload.get("teacherUsername") or "").lstrip("@").lower().strip()

                submission = {
                    "examId": exam_id,
                    "examType": payload.get("examType", "ielts"),
                    "studentName": payload.get("studentName", "O'quvchi"),
                    "teacherUsername": teacher_username,
                    "tasks": payload.get("tasks", []),
                    "createdAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                }
                subs[exam_id] = submission
                save_json(SUBMISSIONS_FILE, subs)

            teacher_notified = False
            if teacher_username and teacher_username in users:
                try:
                    chat_id = users[teacher_username]["chat_id"]
                    send_submission_to_chat(chat_id, submission, is_teacher_notify=True)
                    teacher_notified = True
                except Exception as e:
                    print(f"[Notify Teacher] Xato: {e}")

            ai_prompt = build_ai_prompt(submission)
            simple_text = build_simple_text(submission)

            resp = {
                "ok": True,
                "examId": exam_id,
                "teacherNotified": teacher_notified,
                "aiPrompt": ai_prompt,
                "simpleText": simple_text,
            }
            body = json.dumps(resp, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()


if __name__ == "__main__":
    bot_thread = threading.Thread(target=telegram_bot_loop, daemon=True)
    bot_thread.start()

    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), PlatformHandler)
    print(f"[Web Platform] http://localhost:{PORT} da ishga tushdi!")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer to'xtatildi.")
