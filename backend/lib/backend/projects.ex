defmodule Backend.Projects do
  alias Backend.Repo
  alias Backend.Accounts
  alias Backend.Chats.Conversation
  alias Backend.Projects.Project
  alias Backend.Projects.ProjectMembership
  alias Backend.ChatManager
  alias Backend.Repo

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

  def change_role(attrs, token) do
    case Accounts.get_jwt_identity(token) do
      {:error, reason} ->
        {:error, reason}

      {:ok, user_id} ->
        membership = ChatManager.get_role(attrs["project_id"], user_id)

        if membership do
          case membership.role do
            :owner ->
              case Repo.get_by(Backend.Accounts.User, username: attrs["to_add"]) do
                nil ->
                  {:error, "No Such user found"}

                user_to_change ->
                  role = attrs["role"]

                  to_change =
                    Repo.get_by(ProjectMembership,
                      user_id: user_to_change.id,
                      project_id: attrs["project_id"]
                    )

                  if to_change do
                    case role do
                      :owner ->
                        to_change
                        |> Ecto.Changeset.change(role: :owner)
                        |> Repo.update()

                        Repo.get(Backend.Accounts.User, user_id)
                        |> Ecto.Changeset.change(role: :collaborator)
                        |> Repo.update()

                        {:ok, :role_changes}

                      :collaborator ->
                        to_change
                        |> Ecto.Changeset.change(role: :collaborator)
                        |> Repo.update()

                        {:ok, :role_changed}

                      :user ->
                        to_change
                        |> Ecto.Changeset.change(role: :user)
                        |> Repo.update()

                        {:ok, :role_changed}
                    else
                      case ChatManager.add_user(attrs, token) do
                        {:error, reason} -> {:error, reason}
                        {:ok, _} -> change_role(attrs, token)
                      end
                    end
                  end
              end
          end
        else
          {:error, "No project found"}
        end
    end
  end
end
