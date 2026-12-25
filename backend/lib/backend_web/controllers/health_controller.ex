defmodule BackendWeb.HealthController do
  use BackendWeb, :controller

  def test(conn, _params) do
    json(conn, %{message: "api is live"})
  end
end
