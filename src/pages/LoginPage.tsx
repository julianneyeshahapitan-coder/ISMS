import { useEffect } from "react";
import AuthLayout from "../components/AuthLayout";
import LoginForm from "../components/LoginForm";

export default function LoginPage() {
  useEffect(() => {
    document.title = "Log in | ISMS";
  }, []);

  return (
    <AuthLayout
      prompt="New to ISMS?"
      linkText="Create an account"
      linkTo="/signup"
    >
      <LoginForm />
    </AuthLayout>
  );
}