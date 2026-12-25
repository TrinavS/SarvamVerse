defmodule BackendWeb.ProjectController do
  use BackendWeb, :controller

  alias Backend.Projects

  def create(conn, params) do
    token =
      conn
      |> get_req_header("authorization")
      |> List.first("")
      |> String.replace_prefix("Bearer ", "")

    case Projects.create_project(params, token) do
      {:error, %Ecto.Changeset{} = changeset} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{errors: inspect(changeset.errors)})

      {:error, reason} ->
        json(conn, %{error: reason})

      {:ok, chat} ->
        json(conn, %{project_id: chat.project_id, conversation_id: chat.id})
    end
  end
end
