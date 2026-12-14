import { useEffect } from "react";
import AuthLayout from "../components/AuthLayout";
import SignUpForm from "../components/SignUpForm";

export default function SignUpPage() {
  useEffect(() => {
    document.title = "Sign up | ISMS";
  }, []);

  return (
    <AuthLayout
      prompt="Already have an account?"
      linkText="Log in"
      linkTo="/"
    >
      <SignUpForm />
    </AuthLayout>
  );
}