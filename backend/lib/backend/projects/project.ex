defmodule Backend.Projects.Project do
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "projects" do
    field(:name, :string)
    field(:slug, :string)
    field(:description, :string)

    field(:repository_url, :string)
    field(:website_url, :string)
    field(:logo_url, :string)

    field(:status, Ecto.Enum,
      values: [:draft, :published, :archived],
      default: :draft
    )

    has_many(:memberships, Backend.Projects.ProjectMembership)

    timestamps(type: :utc_datetime)
  end

  def changeset(project, attrs) do
    project
    |> cast(attrs, [
      :name,
      :slug,
      :description,
      :repository_url,
      :website_url,
      :logo_url,
      :status
    ])
    |> validate_required([:name, :slug])
    |> validate_length(:name, min: 2, max: 100)
    |> validate_length(:slug, min: 2, max: 100)
    |> unique_constraint(:slug)
  end
end
