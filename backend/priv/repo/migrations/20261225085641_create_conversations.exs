defmodule Backend.Repo.Migrations.CreateConversations do
  use Ecto.Migration

  def change do
    create table(:conversations, primary_key: false) do
      add(:id, :binary_id, primary_key: true)

      add(:project_id, references(:projects, type: :binary_id), null: false)

      timestamps(type: :utc_datetime)
    end

    # one chat per project
    create(unique_index(:conversations, [:project_id]))
  end
end
