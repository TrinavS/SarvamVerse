defmodule Backend.Repo.Migrations.CreateProjects do
  use Ecto.Migration

  def change do
    create table(:projects, primary_key: false) do
      add(:id, :binary_id, primary_key: true)

      add(:name, :string, null: false)
      add(:slug, :string, null: false)
      add(:description, :string)

      add(:repository_url, :string)
      add(:website_url, :string)
      add(:logo_url, :string)

      add(:status, :string, default: "draft", null: false)

      timestamps(type: :utc_datetime)
    end

    create(unique_index(:projects, [:slug]))
  end
end
