import React from "react";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { LuCircleAlert } from "react-icons/lu";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import url from "../../../../api-network/url";
import type { AppDispatch } from "../../../../store/store";
import { Login } from "../../../../store/UserSlice";
import Button from "../../../ui/Button";
import AuthCard from "../Form/AuthCard";
import type { VerifyOtpResponse } from "../otp-login/types";

// Landing page for the SSO portal: it opens /sso#code=<one-time code>. The
// code is posted to the backend once, and the session it returns is saved
// the same way OtpLoginPage saves a verified OTP.

const API_URL = import.meta.env.VITE_REACT_APP_API_URL || "";
const CODE_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

const INVALID_LINK = "This sign-in link isn't valid. Open Enspeek again from the portal.";
const NO_CONNECTION = "Couldn't reach Enspeek. Check your connection, then open Enspeek again from the portal.";
const NOT_COMPLETED = "Sign-in couldn't be completed. Open Enspeek again from the portal.";

type Session = VerifyOtpResponse["response"] & {
  loginType?: string;
  logintype?: string;
};

type Outcome = { session: Session } | { error: string };

// One request per code: a code works only once, and React Strict Mode runs
// effects twice in development.
const requests = new Map<string, Promise<Outcome>>();

const readCode = (): string | null => {
  const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
  return code && CODE_PATTERN.test(code) ? code : null;
};

// A plain fetch, not apiRequest: this page shows its own message, and must not
// send an earlier session's token or apiToken, toast, or redirect on errors.
const redeem = async (code: string): Promise<Outcome> => {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${url.userSsoLogin.endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
  } catch {
    return { error: NO_CONNECTION };
  }

  const body = await res.json().catch(() => null);
  const session = body?.response;
  if (res.ok && body?.code === 200 && session?.access_token && session?.apitoken) {
    return { session };
  }
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  return { error: message || NOT_COMPLETED };
};

const redeemOnce = (code: string) => {
  let request = requests.get(code);
  if (!request) {
    request = redeem(code);
    requests.set(code, request);
  }
  return request;
};

const SsoLoginPage = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const [code] = React.useState(readCode);
  const [error, setError] = React.useState<string | null>(code ? null : INVALID_LINK);

  React.useEffect(() => {
    // Keep the one-time code out of the address bar and the history.
    window.history.replaceState(null, "", window.location.pathname);
    if (!code) return;

    let active = true;
    redeemOnce(code).then((outcome) => {
      if (!active) return;
      if ("error" in outcome) {
        setError(outcome.error);
        return;
      }

      const session = outcome.session;
      // Drop any earlier session first, as logout does.
      localStorage.clear();
      dispatch({ type: "RESET_STORE" });
      localStorage.setItem("token", session.access_token);
      sessionStorage.setItem(`enspeek-show-free-plan-modal:${session.apitoken}`, "1");
      dispatch(
        Login({
          apiToken: session.apitoken,
          firstName: session.firstname,
          lastName: session.lastname,
          loginType: session.loginType ?? session.logintype,
          userType: session.usertype,
          grp: String(session.grp),
          suggest_login_password: 0,
          updated_on: "",
          enabled: session.enabled,
          planInfoSynced: false,
        })
      );
      navigate("/", { replace: true });
    });

    return () => {
      active = false;
    };
  }, [code, dispatch, navigate]);

  if (!error) {
    return (
      <AuthCard title="Signing you in" subtitle="Opening Enspeek from the portal">
        <div data-test-id="sso-signing-in" className="flex justify-center py-4">
          <AiOutlineLoading3Quarters size={34} className="animate-spin text-action" />
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Couldn't sign you in"
      footer={
        <Button
          type="button"
          data-test-id="sso-go-to-login"
          className="h-12 w-full rounded-xl bg-gradient-to-r from-login-primary to-login-bg-end text-base font-semibold text-white transition-all duration-300 hover:from-login-primary-hover hover:to-login-primary"
          onClick={() => navigate("/login", { replace: true })}
        >
          Go to sign in
        </Button>
      }
    >
      <div
        data-test-id="sso-error"
        className="rounded-2xl border border-[var(--color-brand-primary)]/20 bg-[var(--color-login-input)] px-4 py-5 text-center min-[380px]:px-5"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-login-primary/10 text-login-primary">
          <LuCircleAlert className="h-6 w-6" />
        </div>
        <p className="mt-3 text-wrap break-words text-sm leading-6 text-login-muted">{error}</p>
      </div>
    </AuthCard>
  );
};

export default SsoLoginPage;
