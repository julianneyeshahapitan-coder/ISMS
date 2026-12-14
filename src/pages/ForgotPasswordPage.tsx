import { useEffect } from "react";
import AuthLayout from "../components/AuthLayout";
import ForgotPasswordForm from "../components/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  useEffect(() => {
    document.title = "Forgot password | ISMS";
  }, []);

  return (
    <AuthLayout prompt="Remembered it?" linkText="Log in" linkTo="/">
      <ForgotPasswordForm />
    </AuthLayout>
  );
}