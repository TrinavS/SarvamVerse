defmodule Backend.Projects.ProjectMembership do
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "project_memberships" do
    field(:role, Ecto.Enum, values: [:user, :collaborator, :owner])

    belongs_to(:user, Backend.Accounts.User)
    belongs_to(:project, Backend.Projects.Project)

    timestamps(type: :utc_datetime)
  end

  def changeset(membership, attrs) do
    membership
    |> cast(attrs, [:user_id, :project_id, :role])
    |> validate_required([:user_id, :project_id, :role])
    |> unique_constraint([:user_id, :project_id])
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:project_id)
  end
end
