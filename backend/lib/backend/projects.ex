defmodule Backend.Projects do
  alias Backend.Repo
  alias Backend.Accounts
  alias Backend.Chats.Conversation
  alias Backend.Projects.Project
  alias Backend.Projects.ProjectMembership

  def create_project(attrs, token) do
    case Accounts.get_jwt_identity(token) do
      {:error, reason} ->
        {:error, reason}

      {:ok, user_id} ->
        # the project, its owner and its chat are all saved or none are
        Repo.transact(fn ->
          with {:ok, project} <- %Project{} |> Project.changeset(attrs) |> Repo.insert(),
               {:ok, _} <-
                 %ProjectMembership{}
                 |> ProjectMembership.changeset(%{
                   user_id: user_id,
                   project_id: project.id,
                   role: :owner
                 })
                 |> Repo.insert() do
            Repo.insert(%Conversation{project_id: project.id})
          end
        end)
    end
  end
end
