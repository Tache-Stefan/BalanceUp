import { useEffect, useState } from "react";

import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import { API_BASE_URL } from "../services/api";
import "./HomePage.css";

export function HomePage() {
  const { user } = useAuth();
  const [apiStatus, setApiStatus] = useState<string>("checking...");

  useEffect(() => {
    let active = true;

    fetch(`${API_BASE_URL}/api/v1/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { status?: string }) => {
        if (active) {
          setApiStatus(data.status ?? "ok");
        }
      })
      .catch(() => {
        if (active) {
          setApiStatus("unavailable");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AppLayout
      title="Dashboard"
      subtitle="Personal finance, budgeting, and gamified savings platform."
    >
      <section className="dashboard-summary-card">
        {user ? (
          <p>
            Account: <strong>{user.email}</strong> &middot; Role: <strong>{user.role}</strong>
          </p>
        ) : (
          <p>Signed in with an active session token.</p>
        )}

        <p className="dashboard-api-status">
          Backend API status: <strong>{apiStatus}</strong>
        </p>
      </section>
    </AppLayout>
  );
}
