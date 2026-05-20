import { FormEvent, useState } from "react";
import { KeyRound, Mail } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ProductLogo } from "@/components/brand/ProductLogo";
import { useAppStore } from "@/store/app-store";
import { useSessionStore } from "@/store/session-store";

export default function Login() {
  const navigate = useNavigate();
  const login = useSessionStore((state) => state.login);
  const migrateLegacyConversationRecords = useAppStore((state) => state.migrateLegacyConversationRecords);
  const [email, setEmail] = useState("product@example.com");
  const [code, setCode] = useState("123456");
  const [codeSent, setCodeSent] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    login(email);
    void migrateLegacyConversationRecords();
    navigate("/workspace", { replace: true });
  };

  return (
    <main className="min-h-screen bg-paper px-4 py-4 text-ink sm:px-6 lg:px-8">
      <div className="mx-auto grid min-h-[calc(100vh-32px)] max-w-5xl items-center gap-6 md:grid-cols-[0.9fr_1fr]">
        <section className="hidden text-left md:block">
          <ProductLogo markClassName="size-12 rounded-[18px]" textClassName="hidden" showText={false} />
          <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-ink sm:text-5xl">觅谈 MirrorTalk</h1>
          <p className="mt-3 max-w-sm text-base leading-6 text-stone-600">
            让每一次重要对话，都先被好好准备。
          </p>
        </section>

        <section>
          <form
            onSubmit={handleSubmit}
            className="mx-auto w-full max-w-md rounded-[24px] border border-stone-300/80 bg-parchment/95 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-7"
          >
            <div className="mb-6 md:hidden">
              <ProductLogo markClassName="size-10 rounded-[14px]" />
              <p className="mt-4 text-sm leading-6 text-stone-600">让每一次重要对话，都先被好好准备。</p>
            </div>
            <h2 className="text-2xl font-semibold text-ink">登录</h2>
            <p className="mt-2 text-sm text-stone-500">使用邮箱验证码进入工作台</p>

            <label className="mt-7 block text-sm text-stone-700">
              邮箱
              <span className="mt-2 flex items-center gap-3 rounded-2xl border border-stone-300 bg-white/65 px-4 py-3">
                <Mail className="size-4 text-stone-500" />
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full bg-transparent text-ink outline-none placeholder:text-stone-400"
                  placeholder="name@example.com"
                  type="email"
                />
              </span>
            </label>

            <label className="mt-5 block text-sm text-stone-700">
              验证码
              <span className="mt-2 flex items-center gap-3 rounded-2xl border border-stone-300 bg-white/65 px-4 py-3">
                <KeyRound className="size-4 text-stone-500" />
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="w-full bg-transparent text-ink outline-none placeholder:text-stone-400"
                  placeholder="请输入验证码"
                  inputMode="numeric"
                />
              </span>
            </label>

            <div className="mt-6 grid gap-3 sm:grid-cols-[0.95fr_1.05fr]">
              <button
                type="button"
                onClick={() => setCodeSent(true)}
                className="rounded-full border border-stone-300 bg-white/70 px-4 py-3 text-sm font-medium text-stone-700 transition hover:border-stone-400 hover:bg-white"
              >
                发送验证码
              </button>
              <button type="submit" className="rounded-full bg-[#2f2a24] px-4 py-3 text-sm font-medium text-[#fffaf3] transition hover:bg-[#473f36]">
                登录并进入
              </button>
            </div>

            {codeSent ? <p className="mt-4 text-sm text-stone-500">验证码已发送</p> : null}
          </form>
        </section>
      </div>
    </main>
  );
}
